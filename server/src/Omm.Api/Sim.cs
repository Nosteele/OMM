using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;

namespace Omm.Api;

public class SimOptions
{
    public string Node { get; set; } = "node";
    /// Path to server/sim/runner.js. Relative paths resolve from the API's content root.
    public string Runner { get; set; } = "../../sim/runner.js";
    /// Node processes kept alive. 0 = one per CPU core (at least 1).
    public int Workers { get; set; } = 0;
}

/// Draft: the club's draft plan, or null to let the draft AI pick (CPU sides, clubs without a plan).
public record SimTeam(string Name, MatchPlayer[] Players, GamePlan Plan, DraftPlan? Draft = null);
public record SimOutcome(int Winner, int HomeKills, int AwayKills, int HomeTowers, int AwayTowers, int DurationS, JsonNode Input,
    PlayerLine[] Lines);
/// One player's stat line from one match. Team 0 = home, 1 = away. Champion is a sim champion id.
public record PlayerLine(Guid PlayerId, int Team, string Champion, int Kills, int Deaths, int Assists, int Cs, int Gold, int Damage,
    int Healed, int Level, string[] Items);

/// Runs league matches with the same sim.js the app uses, in a small pool of long-lived Node processes
/// (one job at a time each, JSON lines over stdin/stdout). A match takes about half a second of CPU.
public sealed class SimRunner : IDisposable
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    readonly string node, runner;
    readonly SemaphoreSlim slots;
    readonly ConcurrentBag<Worker> idle = [];
    readonly List<Worker> all = [];
    readonly object gate = new();

    public SimRunner(IOptions<SimOptions> opt, IWebHostEnvironment env)
    {
        var o = opt.Value;
        node = o.Node;
        runner = Path.GetFullPath(Path.IsPathRooted(o.Runner) ? o.Runner : Path.Combine(env.ContentRootPath, o.Runner));
        var n = o.Workers > 0 ? o.Workers : Math.Max(1, Environment.ProcessorCount);
        slots = new SemaphoreSlim(n, n);
    }

    public Task<SimOutcome> Run(int seed, SimTeam home, SimTeam away, CancellationToken ct = default) =>
        Ask(JsonSerializer.Serialize(new { id = Guid.NewGuid(), seed, home, away }, Json), ct);

    /// Re-runs a stored sim input (fixtures.input) exactly as it was given to createMatch.
    public Task<SimOutcome> Replay(JsonNode input, CancellationToken ct = default) =>
        Ask(new JsonObject { ["id"] = Guid.NewGuid().ToString(), ["replay"] = input.DeepClone() }.ToJsonString(), ct);

    async Task<SimOutcome> Ask(string job, CancellationToken ct)
    {
        await slots.WaitAsync(ct);
        Worker? w = null;
        try
        {
            if (!idle.TryTake(out w)) w = Start();
            var line = await w.Ask(job, ct);
            var res = JsonNode.Parse(line)!;
            if (res["ok"]?.GetValue<bool>() != true)
                throw new InvalidOperationException("Sim failed: " + (res["error"]?.ToString() ?? line));
            var outcome = new SimOutcome(res["winner"]!.GetValue<int>(), res["homeKills"]!.GetValue<int>(), res["awayKills"]!.GetValue<int>(),
                res["homeTowers"]!.GetValue<int>(), res["awayTowers"]!.GetValue<int>(), res["durationS"]!.GetValue<int>(), res["input"]!.DeepClone(),
                res["lines"]?.Deserialize<PlayerLine[]>(Json) ?? []);
            idle.Add(w); w = null;
            return outcome;
        }
        finally
        {
            w?.Dispose();          // a worker that failed mid-job is not reused
            slots.Release();
        }
    }

    Worker Start()
    {
        if (!File.Exists(runner)) throw new FileNotFoundException("Sim runner not found. Set Sim:Runner.", runner);
        var w = new Worker(node, runner);
        lock (gate) all.Add(w);
        return w;
    }

    public void Dispose() { lock (gate) foreach (var w in all) w.Dispose(); }

    sealed class Worker : IDisposable
    {
        readonly Process p;
        public Worker(string node, string script)
        {
            p = Process.Start(new ProcessStartInfo(node, [script])
            {
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false,
            }) ?? throw new InvalidOperationException("Couldn't start node.");
            p.ErrorDataReceived += (_, _) => { };
            p.BeginErrorReadLine();
        }
        public async Task<string> Ask(string job, CancellationToken ct)
        {
            await p.StandardInput.WriteLineAsync(job.AsMemory(), ct);
            await p.StandardInput.FlushAsync(ct);
            return await p.StandardOutput.ReadLineAsync(ct) ?? throw new InvalidOperationException("Sim process exited.");
        }
        public void Dispose() { try { if (!p.HasExited) p.Kill(); } catch { } p.Dispose(); }
    }
}
