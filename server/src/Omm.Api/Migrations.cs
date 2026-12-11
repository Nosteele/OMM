using System.Reflection;
using Npgsql;

namespace Omm.Api;

/// Brings the database up to date on startup. Every `server/db/*.sql` file is built into the API, and the ones that have
/// not run on this database yet run in name order, each in its own transaction, recorded in `schema_migrations`.
/// A pull that adds a migration therefore needs no manual SQL: start the API (or run the tests) and it is applied.
/// Each file is written to be safe to run twice, so a database from before this table existed just replays them once.
/// Runs under an advisory lock, so two API instances starting together don't race.
public static class Migrations
{
    const long LockKey = 0x0_4D4D_4D47;   // "OMMG"
    const string Prefix = "Omm.Api.db.";

    public static IEnumerable<(string Name, string Sql)> Embedded()
    {
        var asm = typeof(Migrations).Assembly;
        foreach (var res in asm.GetManifestResourceNames().Where(n => n.StartsWith(Prefix) && n.EndsWith(".sql")).Order(StringComparer.Ordinal))
        {
            using var s = asm.GetManifestResourceStream(res)!;
            using var r = new StreamReader(s);
            yield return (res[Prefix.Length..], r.ReadToEnd());
        }
    }

    public static async Task<string[]> Apply(NpgsqlDataSource db, ILogger log, CancellationToken ct = default)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using (var cmd = new NpgsqlCommand(@"select pg_advisory_lock(@k);
            create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now());", conn))
        {
            cmd.Parameters.AddWithValue("k", LockKey);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        var applied = new List<string>();
        try
        {
            var done = new HashSet<string>();
            await using (var cmd = new NpgsqlCommand("select name from schema_migrations", conn))
            await using (var r = await cmd.ExecuteReaderAsync(ct))
                while (await r.ReadAsync(ct)) done.Add(r.GetString(0));

            foreach (var (name, sql) in Embedded().Where(m => !done.Contains(m.Name)))
            {
                await using var tx = await conn.BeginTransactionAsync(ct);
                await using (var cmd = new NpgsqlCommand("set local client_min_messages = warning;\n" + sql, conn, tx))
                    await cmd.ExecuteNonQueryAsync(ct);
                await using (var cmd = new NpgsqlCommand("insert into schema_migrations (name) values (@n)", conn, tx))
                {
                    cmd.Parameters.AddWithValue("n", name);
                    await cmd.ExecuteNonQueryAsync(ct);
                }
                await tx.CommitAsync(ct);
                applied.Add(name);
                log.LogInformation("Applied database migration {Name}", name);
            }
        }
        finally
        {
            await using var cmd = new NpgsqlCommand("select pg_advisory_unlock(@k)", conn);
            cmd.Parameters.AddWithValue("k", LockKey);
            await cmd.ExecuteNonQueryAsync(CancellationToken.None);
        }
        return applied.ToArray();
    }
}
