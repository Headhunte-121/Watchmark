#[cfg(test)]
mod pruning {
    use std::fs;

    use crate::backup::prune_backups;

    #[test]
    fn test_backup_pruning_logic() {
        let temp_dir = std::env::temp_dir().join("watchmark_backup_test");
        let _ = fs::remove_dir_all(&temp_dir); // clean up any old test
        fs::create_dir_all(&temp_dir).unwrap();

        for i in 0..10 {
            let filename = format!("watchmark_2024-01-{:02}_12-00.bak", i + 1);
            let path = temp_dir.join(&filename);
            fs::write(&path, b"dummy data").unwrap();

            // A short delay ensures file creation times differ. Some filesystems do not reliably track
            // creation time and fall back to modification time.
            std::thread::sleep(std::time::Duration::from_millis(10));
        }

        let count_before = fs::read_dir(&temp_dir).unwrap().count();
        assert_eq!(count_before, 10);

        // Run pruning logic (default retention is 5)
        prune_backups(&temp_dir).unwrap();

        let mut count_after = 0;
        for entry in fs::read_dir(&temp_dir).unwrap() {
            let entry = entry.unwrap();
            if entry.path().is_file() && entry.path().extension().unwrap_or_default() == "bak" {
                count_after += 1;
            }
        }
        assert_eq!(count_after, 5);

        // Clean up
        let _ = fs::remove_dir_all(&temp_dir);
    }
}
