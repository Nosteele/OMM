using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace Omm.Api.Tests;

/// The new-manager tutorial follows the club's real state: each step ticks off when the manager actually does it.
public class TutorialTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    static readonly string[] Roles = ["Top", "Jungle", "Mid", "Carry", "Support"];
    readonly HttpClient http = f.CreateClient();

    async Task<JsonNode> Tutorial(Guid club) => (await http.GetFromJsonAsync<JsonNode>($"/api/clubs/{club}/tutorial"))!;
    static string? Current(JsonNode t) => (string?)t["current"];

    [Fact]
    public async Task Steps_follow_what_the_manager_does()
    {
        var res = await http.PostAsJsonAsync("/api/clubs", new { name = "tut-" + Guid.NewGuid().ToString("N")[..12] });
        var club = (await res.Content.ReadFromJsonAsync<JsonNode>())!;
        var id = Guid.Parse((string)club["id"]!);

        var t = await Tutorial(id);
        Assert.False((bool)t["done"]!);
        Assert.Equal("sign", Current(t));
        Assert.Equal(new[] { "sign", "lineup", "plan", "draft", "match", "league" }, t["steps"]!.AsArray().Select(s => (string)s!["key"]!));

        foreach (var role in Roles)
        {
            var page = (await http.GetFromJsonAsync<JsonNode>($"/api/free-agents?role={role}&maxWage=150&sort=handle&limit=1&offset=300"))!;
            var sign = await http.PostAsJsonAsync($"/api/clubs/{id}/signings", new { playerId = (string)page["items"]![0]!["id"]!, seasons = 1 });
            Assert.Equal(HttpStatusCode.OK, sign.StatusCode);
        }
        Assert.Equal("lineup", Current(await Tutorial(id)));

        var lineup = (await (await http.PutAsJsonAsync($"/api/clubs/{id}/lineup", new { playerIds = Array.Empty<Guid>() })).Content.ReadFromJsonAsync<JsonNode>())!;
        Assert.Equal(5, lineup["lineup"]!.AsArray().Count(x => x is not null));
        Assert.Equal("plan", Current(await Tutorial(id)));

        // Saving a game plan (the AFK strategy for league matches) ticks the plan step.
        Assert.Equal(HttpStatusCode.OK, (await http.PutAsJsonAsync($"/api/clubs/{id}/game-plan", new { aggr = "aggressive", focus = "objectives" })).StatusCode);
        Assert.Equal("draft", Current(await Tutorial(id)));

        Assert.Equal(HttpStatusCode.OK, (await http.PutAsJsonAsync($"/api/clubs/{id}/draft-plan", new { bans = Array.Empty<string>() })).StatusCode);
        Assert.Equal("match", Current(await Tutorial(id)));

        // Optional steps can be skipped; an unknown step is refused.
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PutAsJsonAsync($"/api/clubs/{id}/tutorial", new { seen = "nope" })).StatusCode);
        Assert.Equal("league", Current((await (await http.PutAsJsonAsync($"/api/clubs/{id}/tutorial", new { seen = "match" })).Content.ReadFromJsonAsync<JsonNode>())!));
        var done = (await (await http.PutAsJsonAsync($"/api/clubs/{id}/tutorial", new { seen = "league" })).Content.ReadFromJsonAsync<JsonNode>())!;
        Assert.True((bool)done["done"]!);
        Assert.Null(Current(done));

        // Finished stays finished, even if the roster later loses a role.
        var top = (string)lineup["lineup"]![0]!;
        Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync($"/api/clubs/{id}/releases", new { playerId = top })).StatusCode);
        Assert.True((bool)(await Tutorial(id))["done"]!);
    }

    [Fact]
    public async Task The_tutorial_can_be_skipped()
    {
        var res = await http.PostAsJsonAsync("/api/clubs", new { name = "tut-" + Guid.NewGuid().ToString("N")[..12] });
        var id = Guid.Parse((string)(await res.Content.ReadFromJsonAsync<JsonNode>())!["id"]!);
        var t = (await (await http.PutAsJsonAsync($"/api/clubs/{id}/tutorial", new { done = true })).Content.ReadFromJsonAsync<JsonNode>())!;
        Assert.True((bool)t["done"]!);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"/api/clubs/{Guid.NewGuid()}/tutorial")).StatusCode);
    }
}
