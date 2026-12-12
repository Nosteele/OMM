using Npgsql;
using Omm.Api;

var builder = WebApplication.CreateBuilder(args);

var connString = builder.Configuration.GetConnectionString("Omm")
    ?? throw new InvalidOperationException("Set ConnectionStrings:Omm (or env ConnectionStrings__Omm).");
builder.Services.AddSingleton(NpgsqlDataSource.Create(connString));
builder.Services.Configure<MarketRules>(builder.Configuration.GetSection("Market"));
builder.Services.AddSingleton<Market>();
builder.Services.AddSingleton<Matches>();
builder.Services.AddSingleton<PlayerStats>();
builder.Services.Configure<SimOptions>(builder.Configuration.GetSection("Sim"));
builder.Services.Configure<LeagueOptions>(builder.Configuration.GetSection("League"));
builder.Services.AddSingleton<SimRunner>();
builder.Services.AddSingleton<LeagueClock>();
builder.Services.AddSingleton<DraftCatalog>();
builder.Services.AddSingleton<LeagueService>();
builder.Services.AddSingleton<Tutorial>();
builder.Services.AddHostedService<LeagueTicker>();
builder.Services.AddHostedService<StatsBackfill>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase);

var app = builder.Build();

// Bring the database up to date (every server/db/*.sql not yet recorded in schema_migrations) before anything uses it.
await Migrations.Apply(app.Services.GetRequiredService<NpgsqlDataSource>(), app.Logger);

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");

api.MapGet("/rules", (Microsoft.Extensions.Options.IOptions<MarketRules> r) => r.Value);

api.MapGet("/free-agents", async ([AsParameters] FreeAgentQuery q, Market m) => Results.Ok(await m.FreeAgents(q)));

api.MapGet("/champions", async (string? role, Market m) => Results.Ok(await m.Champions(role)));

api.MapGet("/players/{id:guid}", async (Guid id, Market m) =>
    await m.Player(id) is { } p ? Results.Ok(p) : Results.NotFound());

// Player profile: career totals, Seasons, champions, clubs and recent games, from recorded matches. scope=all|league|friendly.
api.MapGet("/players/{id:guid}/career", async (Guid id, string? scope, PlayerStats s) =>
    await s.Career(id, scope) is { } c ? Results.Ok(c) : Results.NotFound());

// Clubs. No auth yet: these are dev endpoints until accounts exist (Sign in with Apple/Google).
api.MapGet("/clubs", async (Market m) => Results.Ok(await m.Clubs()));

api.MapPost("/clubs", async (NewClub body, Market m, LeagueService league) =>
{
    var name = body.Name?.Trim();
    if (string.IsNullOrEmpty(name) || name.Length > 40) return Results.BadRequest(new { error = "bad_name" });
    var club = await m.CreateClub(name);
    if (club is null) return Results.Conflict(new { error = "name_taken" });
    // A Starter League vs 7 CPU clubs for the rest of the week, then the next weekly draw. The club exists either way:
    // if this fails it still joins the next draw, so creating a club never errors out half-done.
    try { await league.Join(club.Id); }
    catch (Exception e) { app.Logger.LogError(e, "Starter League for {Club} failed; it joins the next draw", club.Id); }
    return Results.Created($"/api/clubs/{club.Id}", club);
});

api.MapGet("/clubs/{id:guid}", async (Guid id, Market m, LeagueService league) =>
{
    if (await m.Club(id) is not { } c) return Results.NotFound();
    await league.Seen(id);
    return Results.Ok(c);
});

api.MapPost("/clubs/{id:guid}/signings", async (Guid id, SignRequest body, Market m) =>
{
    var r = await m.Sign(id, body.PlayerId, body.Seasons);
    return r.Error is null ? Results.Ok(r.Club) : Results.Json(new { error = r.Error, message = r.Message }, statusCode: r.Status);
});

api.MapPost("/clubs/{id:guid}/releases", async (Guid id, ReleaseRequest body, Market m) =>
{
    var r = await m.Release(id, body.PlayerId);
    return r.Error is null ? Results.Ok(r.Club) : Results.Json(new { error = r.Error, message = r.Message }, statusCode: r.Status);
});

api.MapPut("/clubs/{id:guid}/lineup", async (Guid id, LineupRequest body, Market m, LeagueService league) =>
{
    if (await league.LockedUntil(id) is { } k) return Locked(k);
    var r = await m.SetLineup(id, body.PlayerIds);
    return r.Error is null ? Results.Ok(r.Club) : Results.Json(new { error = r.Error, message = r.Message }, statusCode: r.Status);
});

// New-manager tutorial: steps come from the club's real state; `seen` marks a step read or skipped, `done` ends it.
api.MapGet("/clubs/{id:guid}/tutorial", async (Guid id, Tutorial t) =>
    await t.Get(id) is { } v ? Results.Ok(v) : Results.NotFound());

api.MapPut("/clubs/{id:guid}/tutorial", async (Guid id, TutorialUpdate body, Tutorial t) =>
{
    var (v, error) = await t.Update(id, body);
    return error is not null ? Results.BadRequest(new { error, message = "Unknown tutorial step." })
        : v is null ? Results.NotFound() : Results.Ok(v);
});

// Matches. 'cpu' now; 'pvp' answers 501 until online play exists.
api.MapPost("/clubs/{id:guid}/matches", async (Guid id, NewMatch body, Matches m) =>
{
    var r = await m.Create(id, body.Mode);
    return r.Error is null ? Results.Created($"/api/matches/{r.Value!.Id}", r.Value)
        : Results.Json(new { error = r.Error, message = r.Message }, statusCode: r.Status);
});

api.MapGet("/clubs/{id:guid}/matches", async (Guid id, int? limit, Matches m) => Results.Ok(await m.History(id, limit ?? 10)));

api.MapGet("/matches/{id:guid}", async (Guid id, Matches m) =>
    await m.Get(id) is { } x ? Results.Ok(x) : Results.NotFound());

api.MapPost("/clubs/{id:guid}/matches/{matchId:guid}/result", async (Guid id, Guid matchId, MatchReport body, Matches m) =>
{
    var r = await m.Report(id, matchId, body);
    return r.Error is null ? Results.Ok(r.Value) : Results.Json(new { error = r.Error, message = r.Message }, statusCode: r.Status);
});

// League ladder: weekly Splits, tiers, promotion and relegation. Matches are simmed by the server at fixed kickoffs.
api.MapGet("/ladder", async (LeagueService l) => Results.Ok(await l.LadderInfo()));

api.MapGet("/clubs/{id:guid}/league", async (Guid id, LeagueService l) =>
    await l.ForClub(id) is { } v ? Results.Ok(v) : Results.NotFound());

api.MapPost("/clubs/{id:guid}/league/reveal", async (Guid id, LeagueService l) =>
    await l.MarkRevealed(id) ? Results.NoContent() : Results.NotFound());

api.MapGet("/clubs/{id:guid}/history", async (Guid id, LeagueService l) => Results.Ok(await l.History(id)));

// The Bank sheet: balance, weekly wage bill and wage room, what Sunday pays, wages by player and recent coins.
api.MapGet("/clubs/{id:guid}/finances", async (Guid id, LeagueService l) =>
    await l.Finances(id) is { } f ? Results.Ok(f) : Results.NotFound());

api.MapPut("/clubs/{id:guid}/game-plan", async (Guid id, GamePlan body, LeagueService l) =>
{
    if (body is null || !body.Valid)
        return Results.BadRequest(new { error = "bad_plan", message = "aggr: safe, balanced or aggressive; focus: objectives, teamfight or split." });
    if (await l.LockedUntil(id) is { } k) return Locked(k);
    return await l.SetPlan(id, body) is { } p ? Results.Ok(p) : Results.NotFound();
});

// Draft plan for league matches. The body is cleaned, not rejected: unknown or off-role champions and overflow are
// dropped, and the stored plan comes back. Locked like the lineup in the 10 minutes before a kickoff.
api.MapGet("/clubs/{id:guid}/draft-plan", async (Guid id, LeagueService l) =>
    await l.GetDraftPlan(id) is { } p ? Results.Ok(p) : Results.NotFound());

api.MapPut("/clubs/{id:guid}/draft-plan", async (Guid id, System.Text.Json.Nodes.JsonNode? body, LeagueService l) =>
{
    if (body is not System.Text.Json.Nodes.JsonObject)
        return Results.BadRequest(new { error = "bad_plan", message = "Send a draft plan object." });
    if (await l.LockedUntil(id) is { } k) return Locked(k);
    return await l.SetDraftPlan(id, body) is { } p ? Results.Ok(p) : Results.NotFound();
});

api.MapGet("/leagues/{id:guid}", async (Guid id, LeagueService l) =>
    await l.League(id) is { } v ? Results.Ok(v) : Results.NotFound());

api.MapGet("/fixtures/{id:guid}", async (Guid id, LeagueService l) =>
    await l.Fixture(id) is { } v ? Results.Ok(v) : Results.NotFound());

// Dev only: move the league clock forward (runs everything that falls due) and wipe the ladder.
var leagueOpts = app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<LeagueOptions>>().Value;
if (app.Environment.IsDevelopment() || leagueOpts.DevEndpoints)
{
    api.MapGet("/dev/clock", (LeagueClock c) => Results.Ok(new { now = c.Now, offsetHours = c.Offset.TotalHours }));
    api.MapPost("/dev/clock", async (DevClock body, LeagueClock c, LeagueService l) =>
    {
        var target = body.To ?? c.Now + TimeSpan.FromMinutes(body.AdvanceMinutes ?? 0);
        if (!await l.HasSplit() && target > c.Now) c.Offset += target - c.Now;   // no ladder yet: jump straight there
        // Walk forward a few hours at a time so every kickoff, playoff and rollover happens in order, week by week.
        while (c.Now < target)
        {
            var step = target - c.Now;
            c.Offset += step > TimeSpan.FromHours(4) ? TimeSpan.FromHours(4) : step;
            await l.Tick();
        }
        await l.Tick();
        return Results.Ok(new { now = c.Now, offsetHours = c.Offset.TotalHours });
    });
    api.MapPost("/dev/league/reset", async (bool? benchExisting, LeagueService l) => { await l.Reset(benchExisting ?? false); return Results.NoContent(); });
}

app.Run();

static IResult Locked(DateTimeOffset kickoff) => Results.Json(new { error = "locked",
    message = $"Lineups are locked for the match at {kickoff:HH:mm} UTC. Changes apply to the next one." }, statusCode: 409);

public record DevClock(DateTimeOffset? To, double? AdvanceMinutes);

public partial class Program { }
