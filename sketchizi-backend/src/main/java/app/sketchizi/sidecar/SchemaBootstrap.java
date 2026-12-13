package app.sketchizi.sidecar;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;

/** Idempotent schema creation: safe to run on every connection. */
public final class SchemaBootstrap {
  private SchemaBootstrap() {}

  public static final List<String> TABLES = List.of("workspaces", "workspace_tabs", "canvas_splits", "tasks", "task_edges");

  private static final List<String> DDL = List.of(
      """
      CREATE TABLE IF NOT EXISTS workspaces (
        id          UUID PRIMARY KEY,
        owner_id    TEXT NOT NULL,
        name        TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )""",
      """
      CREATE TABLE IF NOT EXISTS workspace_tabs (
        id           UUID PRIMARY KEY,
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        owner_id     TEXT NOT NULL,
        name         TEXT NOT NULL,
        format       TEXT NOT NULL DEFAULT 'excalidraw',
        document     JSONB NOT NULL DEFAULT '{}'::jsonb,
        meta         JSONB NOT NULL DEFAULT '{}'::jsonb,
        revision     INTEGER NOT NULL DEFAULT 1,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )""",
      """
      CREATE TABLE IF NOT EXISTS canvas_splits (
        id         UUID PRIMARY KEY,
        tab_id     UUID NOT NULL REFERENCES workspace_tabs(id) ON DELETE CASCADE,
        position   INTEGER NOT NULL DEFAULT 0,
        document   JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )""",
      """
      CREATE TABLE IF NOT EXISTS tasks (
        owner_id TEXT NOT NULL,
        id       TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        data     JSONB NOT NULL,
        PRIMARY KEY (owner_id, id)
      )""",
      """
      CREATE TABLE IF NOT EXISTS task_edges (
        owner_id TEXT NOT NULL,
        id       TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        data     JSONB NOT NULL,
        PRIMARY KEY (owner_id, id)
      )""",
      "CREATE INDEX IF NOT EXISTS idx_workspace_tabs_workspace ON workspace_tabs(workspace_id)",
      "CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_id)");

  public static void run(JdbcTemplate jdbc) {
    for (String sql : DDL) jdbc.execute(sql);
  }

  public static List<String> missingTables(JdbcTemplate jdbc) {
    List<String> present = jdbc.queryForList(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()", String.class);
    return TABLES.stream().filter(t -> !present.contains(t)).toList();
  }
}
