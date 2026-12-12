using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Omm.Api.Tests;

/// Runs a real ladder end to end on the test database: draw, kickoffs simmed by the server, playoffs, rollover with
/// promotion and relegation, takeovers, and the Season break. The clock is moved with the dev endpoint.
public class LeagueTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    static readonly string[] Roles = ["Top", "Jungle", "Mid", "Carry", "Support"];
    readonly HttpClient http = f.CreateClient();

    // A Monday in winter, far from today, so the schedule is fixed: Mon 2030-01-07 00:00 New York = 05:00 UTC.
    static readonly DateTimeOffset Week1 = DateTimeOffset.Parse("2030-01-07T05:00:00Z");

    async Task Clock(DateTimeOffset to) =>
        Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync("/api/dev/clock", new { to })).StatusCode);

    async Task<ClubInfo> NewClub(string tag)
    {
        var res = await http.PostAsJsonAsync("/api/clubs", new { name = $"lg-{tag}-" + Guid.NewGuid().ToString("N")[..10] });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
    }

    async Task Fill(ClubInfo club, int offset)
    {
        foreach (var role in Roles)
        {
            var page = (await http.GetFromJsonAsync<Page<PlayerSummary>>($"/api/free-agents?role={role}&maxWage=700&sort=handle&limit=1&offset={offset}", Json))!;
            var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/signings", new { playerId = page.Items[0].Id, seasons = 1 });
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        }
    }

    Task<JsonNode> Get(string url) => http.GetFromJsonAsync<JsonNode>(url)!;

    static async Task<string?> ErrorCode(HttpResponseMessage res) =>
        (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();

    [Fact]
    public async Task A_ladder_plays_out_week_by_week()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await http.PostAsync("/api/dev/league/reset?benchExisting=true", null)).StatusCode);
        var clubs = new List<ClubInfo>();
        for (var i = 0; i < 10; i++) { var c = await NewClub($"{i}"); await Fill(c, 40 + i * 7); clubs.Add(c); }

        // ---- The draw: 10 clubs fill Apex (8) and one Premier league with 6 CPU seats. Sealed until opened.
        await Clock(Week1.AddHours(1));
        var ladder = await Get("/api/ladder");
        Assert.Equal(1, (int)ladder["split"]!["week"]!);
        var tiers = ladder["tiers"]!.AsArray();
        Assert.Equal(2, tiers.Count);
        Assert.Equal(8, (int)tiers[0]!["clubs"]!);
        Assert.Equal(2, (int)tiers[1]!["clubs"]!);
        Assert.Equal(6, (int)tiers[1]!["cpuSeats"]!);

        var mine = await Get($"/api/clubs/{clubs[0].Id}/league");
        Assert.True((bool)mine["inLeague"]!);
        Assert.False((bool)mine["revealed"]!);
        Assert.Equal(8, mine["league"]!["seats"]!.AsArray().Count);
        Assert.Equal(28, mine["league"]!["fixtures"]!.AsArray().Count);
        // Before a ball is kicked the bracket is only a projection from the table: 1st v 4th, 2nd v 3rd, final to come.
        var projected = mine["league"]!["playoffs"]!;
        Assert.Equal("projected", (string)projected["state"]!);
        Assert.Equal(4, projected["series"]!.AsArray().Count);
        Assert.Equal((int)mine["league"]!["table"]![0]!["seat"]!, (int)projected["series"]![0]!["home"]!["seat"]!);
        Assert.Null(projected["series"]![2]!["home"]);
        Assert.Null(projected["champion"]);
        Assert.Equal(HttpStatusCode.NoContent, (await http.PostAsync($"/api/clubs/{clubs[0].Id}/league/reveal", null)).StatusCode);
        Assert.True((bool)(await Get($"/api/clubs/{clubs[0].Id}/league"))["revealed"]!);

        // ---- Game plan, and the lineup lock 10 minutes before a kickoff (Mon 12:00 = 17:00 UTC).
        var bad = await http.PutAsJsonAsync($"/api/clubs/{clubs[0].Id}/game-plan", new { aggr = "reckless", focus = "split" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await http.PutAsJsonAsync($"/api/clubs/{clubs[0].Id}/game-plan", new { aggr = "aggressive", focus = "objectives" })).StatusCode);

        // ---- Draft plan: cleaned on save (unknown, off-role and repeated champions dropped), then followed at kickoff.
        Assert.Equal(0, (await Get($"/api/clubs/{clubs[0].Id}/draft-plan"))["roles"]!["Top"]!.AsArray().Count);
        var dp = await http.PutAsJsonAsync($"/api/clubs/{clubs[0].Id}/draft-plan", new
        {
            order = new[] { "Support", "Support", "Nope" },
            roles = new Dictionary<string, string[]> { ["Support"] = ["pell", "pell", "orrery", "nobody", "galefinch"], ["Top"] = ["tollgate"] },
            answers = new object[] { new { @if = "mothwick", then = "galefinch" }, new { @if = "harpa", then = "harpa" } },
            bans = new[] { "cogsley", "cogsley", "zzz" },
            avoidCountered = false,
        });
        Assert.Equal(HttpStatusCode.OK, dp.StatusCode);
        var saved = (await dp.Content.ReadFromJsonAsync<JsonNode>())!;
        Assert.Equal("""["Support","Top","Jungle","Mid","Carry"]""", saved["order"]!.ToJsonString());
        Assert.Equal("""["pell","galefinch"]""", saved["roles"]!["Support"]!.ToJsonString());
        Assert.Single(saved["answers"]!.AsArray());
        Assert.Equal("""["cogsley"]""", saved["bans"]!.ToJsonString());
        Assert.False((bool)saved["avoidCountered"]!);
        Assert.Equal("""["pell","galefinch"]""", (await Get($"/api/clubs/{clubs[0].Id}/league"))["draftPlan"]!["roles"]!["Support"]!.ToJsonString());
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PutAsJsonAsync($"/api/clubs/{clubs[0].Id}/draft-plan", new[] { 1 })).StatusCode);

        await Clock(Week1.AddHours(11).AddMinutes(55));
        var locked = await http.PutAsJsonAsync($"/api/clubs/{clubs[0].Id}/lineup", new { playerIds = Array.Empty<Guid>() });
        Assert.Equal("locked", await ErrorCode(locked));
        Assert.Equal("locked", await ErrorCode(await http.PutAsJsonAsync($"/api/clubs/{clubs[0].Id}/draft-plan", new { bans = Array.Empty<string>() })));

        // ---- Regular season done by Thursday night; the top four are seeded into Saturday's semifinals.
        await Clock(Week1.AddDays(3).AddHours(21));
        var league = (await Get($"/api/clubs/{clubs[0].Id}/league"))["league"]!;
        Assert.Equal("playoffs", (string)league["split"]!["state"]!);
        foreach (var row in league["table"]!.AsArray()) Assert.Equal(7, (int)row!["wins"]! + (int)row["losses"]!);
        var fixtures = league["fixtures"]!.AsArray();
        Assert.All(fixtures.Where(x => (string)x!["stage"]! == "regular"), x => Assert.Equal("done", (string)x!["status"]!));
        Assert.Equal(6, fixtures.Count(x => (string)x!["stage"]! == "semi"));
        // The bracket: seeds from the final table, semis scheduled for Saturday 20:00 (Jan 12 01:00 UTC), final not drawn yet.
        var po = league["playoffs"]!;
        Assert.Equal("semis", (string)po["state"]!);
        var table = league["table"]!.AsArray();
        var sf1 = po["series"]![0]!; var sf2 = po["series"]![1]!;
        Assert.Equal(("semi", 1, 3), ((string)sf1["stage"]!, (int)sf1["round"]!, (int)sf1["bestOf"]!));
        Assert.Equal((1, 4), ((int)sf1["home"]!["seed"]!, (int)sf1["away"]!["seed"]!));
        Assert.Equal((2, 3), ((int)sf2["home"]!["seed"]!, (int)sf2["away"]!["seed"]!));
        Assert.Equal((int)table[0]!["seat"]!, (int)sf1["home"]!["seat"]!);
        Assert.Equal((int)table[3]!["seat"]!, (int)sf1["away"]!["seat"]!);
        Assert.Equal("scheduled", (string)sf1["status"]!);
        Assert.Equal(DateTimeOffset.Parse("2030-01-13T01:00:00Z"), DateTimeOffset.Parse((string)sf1["kickoffAt"]!));
        Assert.Equal("tbd", (string)po["series"]![2]!["status"]!);
        Assert.Equal(3, sf1["games"]!.AsArray().Count);

        // A played fixture carries the exact sim input; the app's own sim replays it to the same result.
        var played = fixtures.First(x => (string)x!["stage"]! == "regular")!;
        var detail = await Get($"/api/fixtures/{(string)played["id"]!}");
        Assert.Equal((int)played["winner"]!, Replay(detail["input"]!));

        // The planned club's drafts follow its plan: Support is its first role, Pell (or Galefinch if Pell is gone) plays Support,
        // and the replay of a planned draft (which carries its lineup) still matches the server's result.
        var planned = fixtures.Where(x => (string)x!["status"]! == "done" && ((string?)x["home"]!["clubId"] == clubs[0].Id.ToString()
            || (string?)x["away"]!["clubId"] == clubs[0].Id.ToString())).ToList();
        Assert.NotEmpty(planned);
        foreach (var fx in planned)
        {
            var input = (await Get($"/api/fixtures/{(string)fx!["id"]!}"))["input"]!;
            var t = (string?)fx["home"]!["clubId"] == clubs[0].Id.ToString() ? 0 : 1;
            var team = input["teams"]![t]!;
            // The draft opens with bans, so look at the side's first pick: its plan's Support, unless Pell was banned or taken first.
            var draft = input["draft"]!.AsArray();
            var first = draft.First(d => (int)d!["team"]! == t && (string?)d["kind"] == "pick")!;
            var before = draft.TakeWhile(d => d != first).Select(d => (string?)d!["id"]).ToHashSet();
            if (before.Contains("pell")) Assert.EndsWith(" priority", (string)first["why"]!);   // Pell banned or taken: the plan moves on
            else
            {
                Assert.Equal("Support priority", (string)first["why"]!);
                Assert.Contains((string)team["lineup"]![4]!, new[] { "pell", "galefinch" });
            }
            Assert.Null(input["teams"]![1 - t]!["lineup"]);   // the CPU or club without a plan drafts with the AI
            Assert.Equal((int)fx["winner"]!, Replay(input));
        }
        var winCredits = 0;
        foreach (var c in clubs) winCredits += (await Ledger(c.Id)).Count(e => e.StartsWith("Win, round"));
        Assert.True(winCredits > 0);

        // ---- Sunday 23:00 rollover: payouts, one champion up from Premier, Apex's 7th and 8th down, next week drawn.
        await Clock(Week1.AddDays(7).AddHours(1));
        var results = new List<JsonNode>();
        foreach (var c in clubs) results.AddRange((await Get($"/api/clubs/{c.Id}/history"))["splits"]!.AsArray()!);
        Assert.Equal(10, results.Count);
        Assert.Equal(1, results.Count(r => (string)r["move"]! == "up"));
        Assert.Equal(2, results.Count(r => (string)r["move"]! == "down" && (int)r["tier"]! == 0));
        Assert.All(results, r => Assert.True((int)r["coins"]! > 0));

<<<<<<< HEAD
        // ---- The playoffs crowned one champion in Apex (all human), shown in history and in the finished bracket.
        var apex = results.Where(r => (int)r["tier"]! == 0).ToList();
        var champ = Assert.Single(apex, r => (string?)r["playoff"] == "champion");
        Assert.Equal(1, (int)champ["place"]!);
        Assert.Equal(new[] { "champion", "runner-up", "third", "fourth" },
            apex.Where(r => r["playoff"] is not null).OrderBy(r => (int)r["place"]!).Select(r => (string)r["playoff"]!));
        var done = (await Get($"/api/leagues/{(string)champ["leagueId"]!}"))["playoffs"]!;
        Assert.Equal("done", (string)done["state"]!);
        var places = done["places"]!.AsArray();
        Assert.Equal(8, places.Count);
        Assert.Equal((string)done["champion"]!["clubId"]!, (string)places[0]!["clubId"]!);
        var fin = done["series"]![2]!;
        Assert.Equal("done", (string)fin["status"]!);
        Assert.Equal(3, Math.Max((int)fin["home"]!["wins"]!, (int)fin["away"]!["wins"]!));
        Assert.InRange(fin["games"]!.AsArray().Count, 3, 5);
        foreach (var sf in done["series"]!.AsArray().Take(2))
        {
            Assert.Equal(2, Math.Max((int)sf!["home"]!["wins"]!, (int)sf["away"]!["wins"]!));
            Assert.InRange(sf["games"]!.AsArray().Count, 2, 3);
        }
        // Every Apex club's place in its history matches the bracket's final order.
        foreach (var c in clubs)
        {
            var h = (await Get($"/api/clubs/{c.Id}/history"))["splits"]![0]!;
            if ((string)h["leagueId"]! != (string)champ["leagueId"]!) continue;
            Assert.Equal((int)h["place"]!, (int)places.First(p => (string?)p!["clubId"] == c.Id.ToString())!["place"]!);
        }
        var champId = (string)done["champion"]!["clubId"]!;
        Assert.Equal(1, (int)(await Get($"/api/clubs/{champId}/history"))["titles"]!);
=======
        // ---- Season breakdown of each finished league: final order matches the history rows, the playoffs are complete.
        foreach (var lid in results.Select(r => (string)r["leagueId"]!).Distinct())
        {
            var b = await Get($"/api/leagues/{lid}/breakdown");
            Assert.True((bool)b["finished"]!);
            var rows = b["standings"]!.AsArray();
            Assert.Equal(8, rows.Count);
            Assert.Equal(Enumerable.Range(1, 8), rows.Select(r => (int)r!["place"]!));
            Assert.Equal("Champion", (string?)rows[0]!["finish"]);
            var po = b["playoffs"]!.AsArray();
            Assert.Equal(new[] { "final", "third", "semi", "semi" }, po.Select(s => (string)s!["stage"]!));
            Assert.All(po, s => Assert.NotNull(s!["winnerSeat"]));
            foreach (var r in results.Where(r => (string)r["leagueId"]! == lid))
            {
                var row = rows.First(x => (string?)x!["name"] is { } n && (int)x!["place"]! == (int)r["place"]!)!;
                Assert.Equal((string)r["move"]!, (string)row["move"]!);
            }
            Assert.All(rows.Where(x => (bool)x!["cpu"]!), x => Assert.Null((string?)x!["move"]));
            Assert.NotEmpty(b["rules"]!.AsArray());
        }
>>>>>>> 5f78d98 (Drop the history leagueId change: PR 36 adds it)
        ladder = await Get("/api/ladder");
        Assert.Equal(2, (int)ladder["split"]!["week"]!);
        Assert.Equal("regular", (string)ladder["split"]!["state"]!);

        // ---- A new club's first Split is a Starter League: it and 7 CPU clubs. Created early Monday, it gets the full 7 rounds.
        var late = await NewClub("late");
        await Fill(late, 120);
        var lateView = await Get($"/api/clubs/{late.Id}/league");
        Assert.True((bool)lateView["inLeague"]!);
        Assert.True((bool)lateView["starter"]!);
        Assert.True((bool)lateView["revealed"]!);   // nothing to reveal: the tutorial introduces it
        Assert.Equal("Starter League", (string)lateView["league"]!["name"]!);
        Assert.Equal(7, lateView["league"]!["seats"]!.AsArray().Count(x => (bool)x!["cpu"]!));
        Assert.Equal(28, lateView["league"]!["fixtures"]!.AsArray().Count);
        Assert.Equal(Week1.AddDays(7).AddHours(12), (DateTimeOffset)lateView["next"]!["kickoffAt"]!);
        Assert.Equal(2, (await Get("/api/ladder"))["tiers"]!.AsArray().Count);   // not part of the pyramid

        // Created on Friday night, it is cut to the 4 weekend rounds, which don't hold up the real leagues' playoffs.
        await Clock(Week1.AddDays(11).AddHours(21));
        var friday = await NewClub("fri");
        var fridayView = await Get($"/api/clubs/{friday.Id}/league");
        Assert.True((bool)fridayView["starter"]!);
        Assert.Equal(16, fridayView["league"]!["fixtures"]!.AsArray().Count);
        Assert.Equal("playoffs", (string)fridayView["split"]!["state"]!);

        // ---- At Sunday's rollover both finish their Starter League (paid like the bottom tier) and are drawn into the
        // bottom tier of the ladder for week 3.
        await Clock(Week1.AddDays(14).AddHours(1));
        ladder = await Get("/api/ladder");
        Assert.Equal(3, (int)ladder["split"]!["week"]!);
        var bottomName = (string)ladder["tiers"]!.AsArray().Last()!["name"]!;
        foreach (var c in new[] { late, friday })
        {
            var h = (await Get($"/api/clubs/{c.Id}/history"))["splits"]!.AsArray();
            Assert.Single(h);
            Assert.True((bool)h[0]!["starter"]!);
            Assert.Equal(c == late ? 7 : 4, (int)h[0]!["wins"]! + (int)h[0]!["losses"]!);
            var v = await Get($"/api/clubs/{c.Id}/league");
            Assert.True((bool)v["inLeague"]!);
            Assert.False((bool)v["starter"]!);
            Assert.Equal(bottomName, (string)v["tierName"]!);
        }
        Assert.Contains(await Ledger(late.Id), e => e.StartsWith("Starter League payout"));

        // ---- Season break after week 4: everyone is a year older and 1-season contracts run out.
        var someone = (await http.GetFromJsonAsync<ClubInfo>($"/api/clubs/{clubs[1].Id}", Json))!.Roster[0];
        await Clock(Week1.AddDays(28).AddHours(1));
        ladder = await Get("/api/ladder");
        Assert.Equal(2, (int)ladder["split"]!["season"]!);
        Assert.Equal(1, (int)ladder["split"]!["week"]!);
        var after = (await http.GetFromJsonAsync<PlayerDetail>($"/api/players/{someone.Id}", Json))!;
        Assert.Equal(someone.Age + 1, after.Age);
        Assert.Null(after.ClubId);
        Assert.Equal("expire", after.History[0].Kind);
    }

    async Task<string[]> Ledger(Guid club) =>
        (await Get($"/api/clubs/{club}/history"))["ledger"]!.AsArray().Select(e => (string)e!["reason"]!).ToArray();

    /// Runs the stored input through prototype/phase0/src/sim.js in Node and returns the winner (0 home, 1 away).
    static int Replay(JsonNode input)
    {
        var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../.."));
        var sim = Path.Combine(root, "prototype", "phase0", "src", "sim.js").Replace("\\", "/");
        var script = $"const OMM=require('{sim}');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{{const S=OMM.createMatch(JSON.parse(s));OMM.runToEnd(S);console.log(S.winner)}})";
        var p = Process.Start(new ProcessStartInfo("node", ["-e", script]) { RedirectStandardInput = true, RedirectStandardOutput = true })!;
        p.StandardInput.Write(input.ToJsonString()); p.StandardInput.Close();
        var outp = p.StandardOutput.ReadToEnd(); p.WaitForExit();
        return int.Parse(outp.Trim());
    }
}
