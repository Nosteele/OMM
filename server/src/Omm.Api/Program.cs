using Npgsql;
using Omm.Api;

var builder = WebApplication.CreateBuilder(args);

var connString = builder.Configuration.GetConnectionString("Omm")
    ?? throw new InvalidOperationException("Set ConnectionStrings:Omm (or env ConnectionStrings__Omm).");
builder.Services.AddSingleton(NpgsqlDataSource.Create(connString));
builder.Services.Configure<MarketRules>(builder.Configuration.GetSection("Market"));
builder.Services.AddSingleton<Market>();
builder.Services.AddSingleton<Matches>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase);

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");

api.MapGet("/rules", (Microsoft.Extensions.Options.IOptions<MarketRules> r) => r.Value);

api.MapGet("/free-agents", async ([AsParameters] FreeAgentQuery q, Market m) => Results.Ok(await m.FreeAgents(q)));

api.MapGet("/champions", async (string? role, Market m) => Results.Ok(await m.Champions(role)));

api.MapGet("/players/{id:guid}", async (Guid id, Market m) =>
    await m.Player(id) is { } p ? Results.Ok(p) : Results.NotFound());

// Clubs. No auth yet: these are dev endpoints until accounts exist (Sign in with Apple/Google).
api.MapGet("/clubs", async (Market m) => Results.Ok(await m.Clubs()));

api.MapPost("/clubs", async (NewClub body, Market m) =>
{
    var name = body.Name?.Trim();
    if (string.IsNullOrEmpty(name) || name.Length > 40) return Results.BadRequest(new { error = "bad_name" });
    var club = await m.CreateClub(name);
    return club is null ? Results.Conflict(new { error = "name_taken" }) : Results.Created($"/api/clubs/{club.Id}", club);
});

api.MapGet("/clubs/{id:guid}", async (Guid id, Market m) =>
    await m.Club(id) is { } c ? Results.Ok(c) : Results.NotFound());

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

api.MapPut("/clubs/{id:guid}/lineup", async (Guid id, LineupRequest body, Market m) =>
{
    var r = await m.SetLineup(id, body.PlayerIds);
    return r.Error is null ? Results.Ok(r.Club) : Results.Json(new { error = r.Error, message = r.Message }, statusCode: r.Status);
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

app.Run();

public partial class Program { }
