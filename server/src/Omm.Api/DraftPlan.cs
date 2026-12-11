using System.Text.Json;
using System.Text.Json.Nodes;

namespace Omm.Api;

public record DraftAnswer(string If, string Then);

/// A club's draft plan for league matches (the server drafts at kickoff while the manager is away).
/// The sim (prototype/phase0/src/sim.js, planChoice) follows it: answers first, then each role in Order from its
/// priority list; anything the plan leaves open goes to the draft AI. Bans are kept for when the draft has ban phases.
public record DraftPlan(int V, string[] Order, Dictionary<string, string[]> Roles, DraftAnswer[] Answers, string[] Bans, bool AvoidCountered)
{
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsEmpty => Answers.Length == 0 && Bans.Length == 0 && Roles.Values.All(l => l.Length == 0);
}

public record DraftChampion(string Id, string Name, string Cls, string[] Roles);
public record DraftLimits(int PerRole, int Answers, int Bans);

/// The sim's champions and the plan limits, read from wwwroot/champions.json (written by build-match.js from sim.js),
/// so the server cleans a plan exactly as sim.js normalizePlan does.
public class DraftCatalog
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public IReadOnlyDictionary<string, DraftChampion> Champions { get; }
    public DraftLimits Limits { get; }
    /// Sim item ids (for checking reported stat lines).
    public IReadOnlySet<string> Items { get; }

    public DraftCatalog(IWebHostEnvironment env) : this(Path.Combine(env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot"), "champions.json")) { }

    public DraftCatalog(string path)
    {
        var root = JsonNode.Parse(File.ReadAllText(path))!;
        Champions = root["champions"]!.Deserialize<DraftChampion[]>(Json)!.ToDictionary(c => c.Id);
        Limits = root["limits"]!.Deserialize<DraftLimits>(Json)!;
        Items = (root["items"]?.AsArray() ?? []).Select(i => i!["id"]!.GetValue<string>()).ToHashSet();
    }

    public static DraftPlan Empty() => new(1, [.. Market.Roles], Market.Roles.ToDictionary(r => r, _ => Array.Empty<string>()), [], [], true);

    /// Cleans any JSON into a valid plan: unknown champions, off-role entries, duplicates and overflow are dropped.
    public DraftPlan Normalize(JsonNode? n)
    {
        var e = Empty();
        if (n is not JsonObject o) return e;
        bool Ok(string? id) => id is not null && Champions.ContainsKey(id);
        static string? Str(JsonNode? x) => x is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
        static string?[] Strings(JsonNode? a) => a is JsonArray arr ? arr.Select(Str).ToArray() : [];

        var order = Strings(o["order"]).Where(r => r is not null && Market.Roles.Contains(r)).Select(r => r!).Distinct().ToList();
        order.AddRange(Market.Roles.Where(r => !order.Contains(r)));

        var roles = new Dictionary<string, string[]>();
        foreach (var r in Market.Roles)
            roles[r] = Strings((o["roles"] as JsonObject)?[r]).Where(id => Ok(id) && Champions[id!].Roles.Contains(r)).Select(id => id!)
                .Distinct().Take(Limits.PerRole).ToArray();

        var answers = (o["answers"] as JsonArray ?? []).Select(a => (If: Str((a as JsonObject)?["if"]), Then: Str((a as JsonObject)?["then"])))
            .Where(a => Ok(a.If) && Ok(a.Then) && a.If != a.Then)
            .Select(a => new DraftAnswer(a.If!, a.Then!)).Take(Limits.Answers).ToArray();

        var bans = Strings(o["bans"]).Where(Ok).Select(id => id!).Distinct().Take(Limits.Bans).ToArray();
        var avoid = o["avoidCountered"] is JsonValue av && av.TryGetValue<bool>(out var b) ? b : true;
        return new(1, [.. order], roles, answers, bans, avoid);
    }
}
