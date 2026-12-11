using Npgsql;
using NpgsqlTypes;

namespace Omm.Api;

public record TutorialStep(string Key, string Title, bool Done, bool Skippable);
public record TutorialInfo(bool Done, string? Current, TutorialStep[] Steps);
public record TutorialUpdate(string? Seen, bool? Done);

/// The new-manager tutorial. Each step is worked out from the club's real state, so the app (web now, Unity later) only
/// shows it: sign a player for every role, confirm the starting five, pick the game plan and save a draft plan (the
/// orders the server follows in league matches while the manager is away), play a CPU friendly, and read how the
/// Starter League and the weekly ladder work. Steps the manager skips or reads are kept in `tutorial_seen`.
public class Tutorial(NpgsqlDataSource db)
{
    public static readonly string[] Keys = ["sign", "lineup", "plan", "draft", "match", "league"];
    static readonly string[] Skippable = ["plan", "draft", "match", "league"];

    public async Task<TutorialInfo?> Get(Guid clubId)
    {
        await using var cmd = db.CreateCommand(@"select c.tutorial_done, c.tutorial_seen,
                (select count(distinct p.role) from players p where p.club_id = c.id),
                c.lineup is not null, c.draft_plan is not null,
                exists (select 1 from matches m where m.home_club_id = c.id and m.mode = 'cpu' and m.status = 'done')
            from clubs c where c.id = @c");
        cmd.Parameters.AddWithValue("c", clubId);
        await using var r = await cmd.ExecuteReaderAsync();
        if (!await r.ReadAsync()) return null;
        var finished = r.GetBoolean(0);
        var seen = r.GetFieldValue<string[]>(1).ToHashSet();
        var roles = (int)r.GetInt64(2);
        var state = new Dictionary<string, bool>
        {
            ["sign"] = roles >= Market.Roles.Length,
            ["lineup"] = roles >= Market.Roles.Length && r.GetBoolean(3),
            ["plan"] = seen.Contains("plan"),
            ["draft"] = r.GetBoolean(4) || seen.Contains("draft"),
            ["match"] = r.GetBoolean(5) || seen.Contains("match"),
            ["league"] = seen.Contains("league"),
        };
        var titles = new Dictionary<string, string>
        {
            ["sign"] = "Sign a player for every role",
            ["lineup"] = "Confirm your starting five",
            ["plan"] = "Pick your game plan",
            ["draft"] = "Save a draft plan",
            ["match"] = "Play a friendly vs CPU",
            ["league"] = "Meet your Starter League",
        };
        var steps = Keys.Select(k => new TutorialStep(k, titles[k], finished || state[k], Skippable.Contains(k))).ToArray();
        var current = steps.FirstOrDefault(s => !s.Done)?.Key;
        await r.DisposeAsync();
        if (!finished && current is null)   // every step done: remember it, so later roster changes don't reopen the tutorial
        {
            await using var done = db.CreateCommand("update clubs set tutorial_done = true where id = @c");
            done.Parameters.AddWithValue("c", clubId);
            await done.ExecuteNonQueryAsync();
        }
        return new(finished || current is null, current, steps);
    }

    /// Marks a step read or skipped (`seen`), or the whole tutorial finished or skipped (`done`).
    public async Task<(TutorialInfo? Info, string? Error)> Update(Guid clubId, TutorialUpdate body)
    {
        if (body.Seen is { } k && !Keys.Contains(k)) return (null, "bad_step");
        await using var cmd = db.CreateCommand(@"update clubs set
                tutorial_seen = case when @k::text is null or @k = any(tutorial_seen) then tutorial_seen else tutorial_seen || @k::text end,
                tutorial_done = tutorial_done or coalesce(@d, false)
            where id = @c returning id");
        cmd.Parameters.AddWithValue("c", clubId);
        cmd.Parameters.Add(new NpgsqlParameter("k", NpgsqlDbType.Text) { Value = (object?)body.Seen ?? DBNull.Value });
        cmd.Parameters.Add(new NpgsqlParameter("d", NpgsqlDbType.Boolean) { Value = (object?)body.Done ?? DBNull.Value });
        if (await cmd.ExecuteScalarAsync() is null) return (null, null);
        return (await Get(clubId), null);
    }
}
