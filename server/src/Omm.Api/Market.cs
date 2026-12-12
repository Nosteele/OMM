using System.Text;
using Microsoft.Extensions.Options;
using Npgsql;
using NpgsqlTypes;

namespace Omm.Api;

public class MarketRules
{
    public int RosterLimit { get; set; } = 8;      // 5 starters + 3 subs (game plan)
    public int StartingBalance { get; set; } = 10000;   // coins a new club starts with
    public int MaxContractSeasons { get; set; } = 3;
    // There is no wage cap. To sign a player the bank must hold this many weeks of the wage bill, new player included
    // (a Season is 4 weeks). Wages are coins per week, taken every Sunday at the rollover.
    public int WageWeeks { get; set; } = 4;
}

// Public shapes. Nothing from player_hidden (true potential, dev rate, temperament, band, talent_z) appears here.
public record PlayerSummary(Guid Id, string Handle, string Role, string Archetype, int Age, int Ovr,
    int PotLow, int PotHigh, int Wage, string[] Traits, int ContractSeasons);
public record Stats(int Mec, int Lan, int Tf, int Mac, int Con, int Com);
public record Mastery(string ChampionId, int Value);
public record Move(string Kind, string Club, int Wage, int Seasons, DateTime At);
public record PlayerDetail(Guid Id, string Handle, string Role, string Archetype, int Age, int Ovr,
    int PotLow, int PotHigh, Stats Stats, string[] Traits, int Wage, int ContractSeasons, int? Buyout,
    Guid? ClubId, string? ClubName, DateOnly? ClassWeek, bool Retired, Mastery[] Mastery, Move[] History);
public record Page<T>(int Total, int Offset, int Limit, T[] Items);
// Lineup: starting five in Top, Jungle, Mid, Carry, Support order (null where the roster has nobody for that role).
// Balance: coins in the bank. WageBill: the roster's wages, coins per week, taken every Sunday at the rollover.
// WageRoom: how much more weekly wage the club can take on right now (bank / WageWeeks - WageBill; negative = none).
public record ClubInfo(Guid Id, string Name, int WageBill, int Balance, int WageRoom, int RosterLimit, PlayerSummary[] Roster,
    Guid?[] Lineup, int Wins, int Losses);
public record ClubListItem(Guid Id, string Name, int RosterSize);
public record NewClub(string? Name);
public record SignRequest(Guid PlayerId, int Seasons = 1);
public record ReleaseRequest(Guid PlayerId);
public record LineupRequest(Guid[]? PlayerIds);
public record MarketResult(ClubInfo? Club, string? Error = null, string? Message = null, int Status = 200);

public class FreeAgentQuery
{
    public string? Role { get; set; }
    public string? Q { get; set; }
    public int? MinOvr { get; set; }
    public int? MinPot { get; set; }
    public int? MaxAge { get; set; }
    public int? MaxWage { get; set; }
    public string? Champion { get; set; }
    public string? Sort { get; set; }   // ovr | pot | age | wage | handle
    public string? Dir { get; set; }    // asc | desc
    public int? Limit { get; set; }
    public int? Offset { get; set; }
}

public class Market(NpgsqlDataSource db, IOptions<MarketRules> rules)
{
    public static readonly string[] Roles = ["Top", "Jungle", "Mid", "Carry", "Support"];
    internal const string SummaryCols = "p.id, p.handle, p.role, p.archetype, p.age, p.ovr, p.pot_low, p.pot_high, p.wage, p.traits, p.contract_seasons";

    MarketRules R => rules.Value;
    public int WageWeeks => R.WageWeeks;

    internal static PlayerSummary ReadSummary(NpgsqlDataReader r, int o = 0) => new(
        r.GetGuid(o), r.GetString(o + 1), r.GetString(o + 2), r.GetString(o + 3), r.GetInt16(o + 4), r.GetInt16(o + 5),
        r.GetInt16(o + 6), r.GetInt16(o + 7), r.GetInt32(o + 8), r.GetFieldValue<string[]>(o + 9), r.GetInt16(o + 10));

    public async Task<Page<PlayerSummary>> FreeAgents(FreeAgentQuery q)
    {
        var limit = Math.Clamp(q.Limit ?? 50, 1, 100);
        var offset = Math.Max(q.Offset ?? 0, 0);
        var sql = new StringBuilder($"select {SummaryCols}, count(*) over() from players p where p.club_id is null and not p.retired");
        var cmd = new NpgsqlCommand();

        if (!string.IsNullOrEmpty(q.Role))
        {
            var role = Roles.FirstOrDefault(x => x.Equals(q.Role, StringComparison.OrdinalIgnoreCase));
            if (role is null) return new(0, offset, limit, []);
            sql.Append(" and p.role = @role"); cmd.Parameters.AddWithValue("role", role);
        }
        if (!string.IsNullOrWhiteSpace(q.Q))
        {
            sql.Append(" and p.handle ilike @q");
            cmd.Parameters.AddWithValue("q", "%" + q.Q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%");
        }
        if (q.MinOvr is { } mo) { sql.Append(" and p.ovr >= @minOvr"); cmd.Parameters.AddWithValue("minOvr", (short)Math.Clamp(mo, 0, 99)); }
        if (q.MinPot is { } mp) { sql.Append(" and p.pot_high >= @minPot"); cmd.Parameters.AddWithValue("minPot", (short)Math.Clamp(mp, 0, 99)); }
        if (q.MaxAge is { } ma) { sql.Append(" and p.age <= @maxAge"); cmd.Parameters.AddWithValue("maxAge", (short)Math.Clamp(ma, 0, 99)); }
        if (q.MaxWage is { } mw) { sql.Append(" and p.wage <= @maxWage"); cmd.Parameters.AddWithValue("maxWage", mw); }
        if (!string.IsNullOrEmpty(q.Champion))
        {
            sql.Append(" and exists (select 1 from player_mastery m where m.player_id = p.id and m.champion_id = @champ)");
            cmd.Parameters.AddWithValue("champ", q.Champion);
        }

        var col = q.Sort?.ToLowerInvariant() switch
        {
            "pot" => "p.pot_high", "age" => "p.age", "wage" => "p.wage", "handle" => "p.handle", _ => "p.ovr",
        };
        var defaultAsc = col is "p.age" or "p.handle" or "p.wage";
        var asc = q.Dir?.ToLowerInvariant() switch { "asc" => true, "desc" => false, _ => defaultAsc };
        sql.Append($" order by {col} {(asc ? "asc" : "desc")}, p.id limit {limit} offset {offset}");

        await using var conn = await db.OpenConnectionAsync();
        cmd.Connection = conn; cmd.CommandText = sql.ToString();
        await using var r = await cmd.ExecuteReaderAsync();
        var items = new List<PlayerSummary>(); var total = 0;
        while (await r.ReadAsync()) { items.Add(ReadSummary(r)); total = (int)r.GetInt64(11); }
        return new(total, offset, limit, items.ToArray());
    }

    public async Task<string[]> Champions(string? role)
    {
        await using var cmd = db.CreateCommand(
            "select distinct champion_id from player_mastery where @prefix = '' or champion_id like @prefix order by 1");
        cmd.Parameters.AddWithValue("prefix", string.IsNullOrEmpty(role) ? "" : $"champ_{role.ToLowerInvariant()}_%");
        var list = new List<string>();
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync()) list.Add(r.GetString(0));
        return list.ToArray();
    }

    public async Task<PlayerDetail?> Player(Guid id)
    {
        await using var conn = await db.OpenConnectionAsync();
        PlayerDetail? p;
        await using (var cmd = new NpgsqlCommand(@"
            select p.id, p.handle, p.role, p.archetype, p.age, p.ovr, p.pot_low, p.pot_high,
                   p.mec, p.lan, p.tf, p.mac, p.con, p.com, p.traits, p.wage, p.contract_seasons, p.buyout,
                   p.club_id, c.name, p.class_week, p.retired
            from players p left join clubs c on c.id = p.club_id where p.id = @id", conn))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            p = new PlayerDetail(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetInt16(4), r.GetInt16(5),
                r.GetInt16(6), r.GetInt16(7),
                new Stats(r.GetInt16(8), r.GetInt16(9), r.GetInt16(10), r.GetInt16(11), r.GetInt16(12), r.GetInt16(13)),
                r.GetFieldValue<string[]>(14), r.GetInt32(15), r.GetInt16(16), r.IsDBNull(17) ? null : r.GetInt32(17),
                r.IsDBNull(18) ? null : r.GetGuid(18), r.IsDBNull(19) ? null : r.GetString(19),
                r.IsDBNull(20) ? null : r.GetFieldValue<DateOnly>(20), r.GetBoolean(21), [], []);
        }
        var mastery = new List<Mastery>();
        await using (var cmd = new NpgsqlCommand("select champion_id, mastery from player_mastery where player_id = @id order by mastery desc", conn))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) mastery.Add(new(r.GetString(0), r.GetInt16(1)));
        }
        var history = new List<Move>();
        await using (var cmd = new NpgsqlCommand(@"select m.kind, c.name, m.wage, m.seasons, m.created_at
            from player_moves m join clubs c on c.id = m.club_id where m.player_id = @id order by m.created_at desc, m.id desc limit 20", conn))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) history.Add(new(r.GetString(0), r.GetString(1), r.GetInt32(2), r.GetInt16(3), r.GetDateTime(4)));
        }
        return p with { Mastery = mastery.ToArray(), History = history.ToArray() };
    }

    public async Task<ClubListItem[]> Clubs()
    {
        await using var cmd = db.CreateCommand(@"select c.id, c.name, (select count(*) from players p where p.club_id = c.id)
            from clubs c order by c.created_at");
        var list = new List<ClubListItem>();
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync()) list.Add(new(r.GetGuid(0), r.GetString(1), (int)r.GetInt64(2)));
        return list.ToArray();
    }

    public async Task<ClubInfo?> CreateClub(string name)
    {
        await using var cmd = db.CreateCommand(@"with c as (insert into clubs (name, balance) values (@n, @b) on conflict (name) do nothing returning id)
            , l as (insert into club_ledger (club_id, amount, reason) select id, @b, 'Starting funds' from c)
            select id from c");
        cmd.Parameters.AddWithValue("n", name);
        cmd.Parameters.AddWithValue("b", R.StartingBalance);
        var id = await cmd.ExecuteScalarAsync();
        return id is Guid g ? await Club(g) : null;
    }

    public async Task<ClubInfo?> Club(Guid id)
    {
        await using var conn = await db.OpenConnectionAsync();
        return await LoadClub(conn, null, id);
    }

    internal async Task<ClubInfo?> LoadClub(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid id)
    {
        string name; Guid?[] stored; int balance;
        await using (var cmd = new NpgsqlCommand("select name, lineup, balance from clubs where id = @id", conn, tx))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            name = r.GetString(0);
            stored = r.IsDBNull(1) ? [] : r.GetFieldValue<Guid?[]>(1);
            balance = r.GetInt32(2);
        }
        var roster = new List<PlayerSummary>();
        await using (var cmd = new NpgsqlCommand($@"select {SummaryCols} from players p where p.club_id = @id
            order by array_position(array['Top','Jungle','Mid','Carry','Support'], p.role), p.ovr desc", conn, tx))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) roster.Add(ReadSummary(r));
        }
        int wins = 0, losses = 0;
        await using (var cmd = new NpgsqlCommand(@"select
              count(*) filter (where (home_club_id = @id and winner = 0) or (away_club_id = @id and winner = 1)),
              count(*) filter (where (home_club_id = @id and winner = 1) or (away_club_id = @id and winner = 0))
            from matches where status = 'done' and (home_club_id = @id or away_club_id = @id)", conn, tx))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync(); wins = (int)r.GetInt64(0); losses = (int)r.GetInt64(1);
        }
        var bill = roster.Sum(p => p.Wage);
        return new ClubInfo(id, name, bill, balance, WageRoom(balance, bill), R.RosterLimit, roster.ToArray(),
            ResolveLineup(stored, roster), wins, losses);
    }

    /// The stored choice for each role if that player is still on the roster in that role, else the best OVR for the role.
    /// Roster arrives sorted by role then OVR descending.
    internal static Guid?[] ResolveLineup(Guid?[] stored, IReadOnlyList<PlayerSummary> roster)
    {
        var lineup = new Guid?[Roles.Length];
        for (var i = 0; i < Roles.Length; i++)
        {
            var pick = i < stored.Length ? stored[i] : null;
            lineup[i] = pick is { } g && roster.Any(p => p.Id == g && p.Role == Roles[i]) ? pick
                : roster.FirstOrDefault(p => p.Role == Roles[i])?.Id;
        }
        return lineup;
    }

    /// Sets the starting five. Any subset of the roster with at most one player per role; unlisted roles fall back to best OVR.
    public async Task<MarketResult> SetLineup(Guid clubId, Guid[]? playerIds)
    {
        playerIds ??= [];
        if (playerIds.Length > Roles.Length || playerIds.Distinct().Count() != playerIds.Length)
            return Fail(400, "bad_lineup", "Pick at most one player per role.");
        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var club = await LoadClub(conn, tx, clubId);
        if (club is null) return Fail(404, "club_not_found", "Club not found.");
        var lineup = new Guid?[Roles.Length];
        foreach (var pid in playerIds)
        {
            var p = club.Roster.FirstOrDefault(x => x.Id == pid);
            if (p is null) return Fail(409, "not_on_roster", "That player isn't on your roster.");
            var slot = Array.IndexOf(Roles, p.Role);
            if (lineup[slot] is not null) return Fail(400, "bad_lineup", $"Two {p.Role} players picked. Pick one per role.");
            lineup[slot] = pid;
        }
        await using (var cmd = new NpgsqlCommand("update clubs set lineup = @l where id = @c", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.Add(new NpgsqlParameter("l", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = lineup });
            await cmd.ExecuteNonQueryAsync();
        }
        club = await LoadClub(conn, tx, clubId);
        await tx.CommitAsync();
        return new(club);
    }

    /// Weekly wage a club can still add: the bank must hold WageWeeks weeks of the whole wage bill.
    internal int WageRoom(int balance, int bill) => balance < 0 ? -bill : balance / R.WageWeeks - bill;

    internal static string Coins(int n) => n.ToString("N0", System.Globalization.CultureInfo.InvariantCulture);

    internal static MarketResult Fail(int status, string error, string message) => new(null, error, message, status);

    /// Signs a free agent at their listed wage. One transaction: the club row is locked so roster/money checks
    /// can't race, and the player row is locked so two clubs can never both get the same player.
    public async Task<MarketResult> Sign(Guid clubId, Guid playerId, int seasons)
    {
        if (seasons < 1 || seasons > R.MaxContractSeasons)
            return Fail(400, "bad_seasons", $"Contract length must be 1 to {R.MaxContractSeasons} seasons.");

        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();

        await using (var cmd = new NpgsqlCommand("select 1 from clubs where id = @c for update", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            if (await cmd.ExecuteScalarAsync() is null) return Fail(404, "club_not_found", "Club not found.");
        }

        int count, payroll;
        await using (var cmd = new NpgsqlCommand("select count(*), coalesce(sum(wage), 0) from players where club_id = @c", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync(); count = (int)r.GetInt64(0); payroll = (int)r.GetInt64(1);
        }

        int wage; Guid? owner; bool retired; string handle;
        await using (var cmd = new NpgsqlCommand("select wage, club_id, retired, handle from players where id = @p for update", conn, tx))
        {
            cmd.Parameters.AddWithValue("p", playerId);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return Fail(404, "player_not_found", "Player not found.");
            wage = r.GetInt32(0); owner = r.IsDBNull(1) ? null : r.GetGuid(1); retired = r.GetBoolean(2); handle = r.GetString(3);
        }

        if (retired) return Fail(409, "retired", $"{handle} has retired.");
        if (owner == clubId) return Fail(409, "already_yours", $"{handle} is already on your roster.");
        if (owner is not null) return Fail(409, "taken", $"{handle} was just signed by another club.");
        if (count >= R.RosterLimit) return Fail(409, "roster_full", $"Your roster is full ({R.RosterLimit}). Release someone first.");
        // No wage cap. The bank has to hold WageWeeks weeks of the wage bill with this player on it.
        int balance;
        await using (var cmd = new NpgsqlCommand("select balance from clubs where id = @c", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            balance = Convert.ToInt32(await cmd.ExecuteScalarAsync());
        }
        if (balance < 0)
            return Fail(409, "in_the_red", $"Your bank is at {Coins(balance)}. Wins and Sunday's income will bring it back; you can sign again once it's above zero.");
        var need = (payroll + wage) * R.WageWeeks;
        if (need > balance)
            return Fail(409, "cant_afford", $"Signing {handle} makes your wages {Coins(payroll + wage)} a week. To sign, your bank must hold " +
                $"{R.WageWeeks} weeks of wages ({Coins(need)}); you have {Coins(balance)}. Release a player or earn {Coins(need - balance)} more.");

        await using (var cmd = new NpgsqlCommand(@"update players set club_id = @c, contract_seasons = @s, updated_at = now() where id = @p;
            insert into player_moves (player_id, club_id, kind, wage, seasons) values (@p, @c, 'sign', @w, @s);", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.AddWithValue("p", playerId);
            cmd.Parameters.AddWithValue("s", (short)seasons);
            cmd.Parameters.AddWithValue("w", wage);
            await cmd.ExecuteNonQueryAsync();
        }
        var club = await LoadClub(conn, tx, clubId);
        await tx.CommitAsync();
        return new(club);
    }

    public async Task<MarketResult> Release(Guid clubId, Guid playerId)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        await using (var cmd = new NpgsqlCommand("select 1 from clubs where id = @c for update", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            if (await cmd.ExecuteScalarAsync() is null) return Fail(404, "club_not_found", "Club not found.");
        }
        await using (var cmd = new NpgsqlCommand(@"
            with r as (update players set club_id = null, contract_seasons = 0, updated_at = now()
                       where id = @p and club_id = @c returning id, wage)
            insert into player_moves (player_id, club_id, kind, wage, seasons)
            select id, @c, 'release', wage, 0 from r returning 1", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.AddWithValue("p", playerId);
            if (await cmd.ExecuteScalarAsync() is null) return Fail(409, "not_on_roster", "That player isn't on your roster.");
        }
        var club = await LoadClub(conn, tx, clubId);
        await tx.CommitAsync();
        return new(club);
    }
}
