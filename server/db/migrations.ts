import type { DatabaseSync } from "node:sqlite";

interface Migration {
  id: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    id: "001_initial_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS _migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar TEXT NOT NULL DEFAULT 'p02',
        bio TEXT NOT NULL DEFAULT '',
        joined_label TEXT NOT NULL DEFAULT 'dec 2026',
        tag_label TEXT NOT NULL DEFAULT 'builder',
        theme TEXT NOT NULL DEFAULT 'dark',
        match_system INTEGER NOT NULL DEFAULT 0,
        warm_glow INTEGER NOT NULL DEFAULT 1,
        reduce_motion INTEGER NOT NULL DEFAULT 0,
        join_cam_off INTEGER NOT NULL DEFAULT 0,
        show_terminal_when_cam_off INTEGER NOT NULL DEFAULT 1,
        notify_room_soon INTEGER NOT NULL DEFAULT 1,
        notify_follow_live INTEGER NOT NULL DEFAULT 1,
        show_setup_on_tile INTEGER NOT NULL DEFAULT 1,
        leaderboard_opt_in INTEGER NOT NULL DEFAULT 1,
        daily_goal_minutes INTEGER NOT NULL DEFAULT 180,
        api_token TEXT NOT NULL UNIQUE,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_setup_items (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('agent','skill','stack')),
        name TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'cursor',
        meta TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'everyone' CHECK(visibility IN ('everyone','rooms','only_me')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_projects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        progress_pct INTEGER NOT NULL DEFAULT 0,
        tasks_done INTEGER NOT NULL DEFAULT 0,
        tasks_total INTEGER NOT NULL DEFAULT 0,
        due_label TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        repo_url TEXT NOT NULL DEFAULT '',
        tile_label TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'rooms' CHECK(visibility IN ('everyone','rooms','only_me')),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'pomodoro',
        mode_label TEXT NOT NULL DEFAULT 'pomodoro 25/5',
        focus_minutes INTEGER NOT NULL DEFAULT 25,
        break_minutes INTEGER NOT NULL DEFAULT 5,
        is_one_on_one INTEGER NOT NULL DEFAULT 0,
        max_participants INTEGER NOT NULL DEFAULT 64,
        tags_json TEXT NOT NULL DEFAULT '[]',
        scheduled_for TEXT,
        camera_optional INTEGER NOT NULL DEFAULT 0,
        invite_code TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        timer_status TEXT NOT NULL DEFAULT 'running' CHECK(timer_status IN ('running','paused')),
        timer_phase TEXT NOT NULL DEFAULT 'focus' CHECK(timer_phase IN ('focus','break')),
        timer_round INTEGER NOT NULL DEFAULT 1,
        timer_total_rounds INTEGER NOT NULL DEFAULT 4,
        timer_remaining_sec INTEGER NOT NULL DEFAULT 1500,
        timer_updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS room_demo_participants (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        is_terminal INTEGER NOT NULL DEFAULT 0,
        terminal_file TEXT NOT NULL DEFAULT '',
        terminal_html TEXT NOT NULL DEFAULT '',
        is_muted INTEGER NOT NULL DEFAULT 0,
        is_talking INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS room_messages (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        minutes_spent INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS focus_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        room_id TEXT REFERENCES rooms(id) ON DELETE SET NULL,
        room_name TEXT NOT NULL DEFAULT 'Solo focus',
        task_title TEXT NOT NULL DEFAULT 'Focus block',
        duration_minutes INTEGER NOT NULL,
        rounds INTEGER NOT NULL DEFAULT 1,
        started_at TEXT NOT NULL,
        ended_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scheduled_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        room_slug TEXT NOT NULL DEFAULT '',
        subtitle TEXT NOT NULL DEFAULT '',
        scheduled_time TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS token_usage (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tokens INTEGER NOT NULL,
        agent TEXT NOT NULL DEFAULT 'cursor',
        project TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('api','manual','seed')),
        recorded_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS livestreams (
        id TEXT PRIMARY KEY,
        host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Coding',
        visibility TEXT NOT NULL DEFAULT 'public',
        tags_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'live' CHECK(status IN ('live','scheduled','ended')),
        viewer_count INTEGER NOT NULL DEFAULT 1,
        show_setup INTEGER NOT NULL DEFAULT 1,
        show_project INTEGER NOT NULL DEFAULT 1,
        show_timer INTEGER NOT NULL DEFAULT 0,
        allow_watch_parties INTEGER NOT NULL DEFAULT 1,
        code_preview TEXT NOT NULL DEFAULT '',
        code_tab TEXT NOT NULL DEFAULT 'page.tsx',
        scheduled_label TEXT NOT NULL DEFAULT '',
        started_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS stream_messages (
        id TEXT PRIMARY KEY,
        stream_id TEXT NOT NULL REFERENCES livestreams(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS follows (
        follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (follower_id, following_id)
      );

      CREATE TABLE IF NOT EXISTS watch_parties (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        video_url TEXT NOT NULL DEFAULT '',
        video_title TEXT NOT NULL DEFAULT '',
        video_source TEXT NOT NULL DEFAULT 'demo' CHECK(video_source IN ('youtube','video','demo')),
        duration_sec INTEGER NOT NULL DEFAULT 2890,
        playback_state TEXT NOT NULL DEFAULT 'playing' CHECK(playback_state IN ('playing','paused')),
        position_sec REAL NOT NULL DEFAULT 0,
        position_updated_at TEXT NOT NULL,
        autoplay_next INTEGER NOT NULL DEFAULT 1,
        chapters_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS party_queue (
        id TEXT PRIMARY KEY,
        party_id TEXT NOT NULL REFERENCES watch_parties(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        author_label TEXT NOT NULL DEFAULT '',
        duration_label TEXT NOT NULL DEFAULT '15 min',
        video_url TEXT NOT NULL DEFAULT '',
        video_source TEXT NOT NULL DEFAULT 'youtube',
        thumb_avatar TEXT NOT NULL DEFAULT 'p04',
        thumb_term TEXT NOT NULL DEFAULT '',
        suggested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        played INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS party_queue_votes (
        queue_item_id TEXT NOT NULL REFERENCES party_queue(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (queue_item_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS party_messages (
        id TEXT PRIMARY KEY,
        party_id TEXT NOT NULL REFERENCES watch_parties(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS room_reminders (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_type TEXT NOT NULL CHECK(target_type IN ('room','stream')),
        target_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, target_type, target_id)
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_focus_user_ended ON focus_sessions(user_id, ended_at);
      CREATE INDEX IF NOT EXISTS idx_tokens_user_recorded ON token_usage(user_id, recorded_at);
      CREATE INDEX IF NOT EXISTS idx_room_msgs_room ON room_messages(room_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_stream_msgs_stream ON stream_messages(stream_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_party_msgs_party ON party_messages(party_id, created_at);
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    (db.prepare("SELECT id FROM _migrations").all() as { id: string }[]).map((r) => r.id)
  );
  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) continue;
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO _migrations (id, applied_at) VALUES (?, ?)").run(
        m.id,
        new Date().toISOString()
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}
