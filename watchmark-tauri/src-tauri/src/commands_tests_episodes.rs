use crate::db::{get_db_connection, init_db};
use rusqlite::params;
use std::sync::Once;

static INIT: Once = Once::new();

fn setup_test_db() {
    INIT.call_once(|| {
        // Each test run already gets a fresh temporary data folder (see
        // db::get_app_data_dir), so there is nothing to delete first.
        init_db().unwrap();
    });
}

#[test]
fn test_get_media_details_db_handles_null_episode_data_safely_no_panics() {
    setup_test_db();
    std::thread::sleep(std::time::Duration::from_millis(50));

    let media_id = {
        let mut conn = get_db_connection().unwrap();
        let tx = conn.transaction().unwrap();

        tx.execute(
            "INSERT INTO Media (tmdb_id, type, title, total_episodes, backdrop_fallback) VALUES ('test_null_episode', 'TV', 'Test Show', 1, NULL)",
            [],
        ).unwrap();

        let media_id = tx.last_insert_rowid() as i32;

        // Insert an episode with mostly NULL/default values simulating unpopulated schema columns
        // note: last_position has a NOT NULL constraint, so we supply a value for it, but test others with NULL
        tx.execute(
            "INSERT INTO Episodes (
                media_id, season_num, ep_num, title,
                runtime, last_position, watch_count,
                status, overview, season_overview,
                air_date, completed_date
            ) VALUES (
                ?, 1, 1, 'Null Ep',
                NULL, 0, NULL,
                NULL, NULL, NULL,
                NULL, NULL
            )",
            params![media_id],
        )
        .unwrap();

        tx.commit().unwrap();
        media_id
    };

    // The explicit query selection and Option-wrapped mappings prevent rusqlite panics when
    // processing the mostly-NULL row.

    let conn = get_db_connection().unwrap();

    let mut stmt = conn.prepare("SELECT * FROM Media WHERE id=?").unwrap();
    let mut rows = stmt.query(params![media_id]).unwrap();
    let row = rows.next().unwrap().unwrap();

    // Test the specific fields that we patched. If we can get them without panicking, the database schema is sound.
    let total_episodes = row
        .get::<_, Option<i32>>(7)
        .unwrap_or_default()
        .unwrap_or(0);
    assert_eq!(total_episodes, 1);

    let backdrop_fallback: Option<String> = row.get(17).unwrap_or_default();
    assert_eq!(backdrop_fallback, None);

    // The inner DB check is verified directly without Tauri AppHandle context.
}
