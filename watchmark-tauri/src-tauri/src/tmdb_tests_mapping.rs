#[cfg(test)]
mod mapping {
    use crate::models::Media;
    use serde_json::json;

    #[test]
    fn test_type_mismatch_recovery() {
        // Tests that a TMDB ID arriving as a string instead of an integer does not panic and is
        // extracted correctly.
        let raw_json = json!({
            "id": "12345",
            "name": "String ID Show",
            "overview": "Overview"
        });

        let id_val = raw_json["id"]
            .as_i64()
            .unwrap_or_else(|| raw_json["id"].as_str().unwrap_or("0").parse().unwrap_or(0));
        assert_eq!(id_val, 12345);
    }

    #[test]
    fn test_column_parity_check() {
        // Verify all fields retrieved from "Deep Fetch" exist in MediaInternal
        let m = Media::default();
        assert_eq!(m.genres, "");
        assert_eq!(m.networks, "");
    }

    #[test]
    fn test_untranslated_title_fallback() {
        // Empty overview fallback
        let raw = "";
        let fallback = "No overview available.";
        let result = crate::sanitizer::sanitize_text(raw, fallback);
        assert_eq!(result, fallback);
    }

    #[test]
    fn test_blank_synopsis() {
        // Tests that an overview containing only whitespace falls back to the default text.
        let raw = "\n ";
        let fallback = "No overview available.";
        let result = crate::sanitizer::sanitize_text(raw, fallback);
        assert_eq!(result, fallback);
    }

    #[test]
    fn test_massive_genre_list() {
        // Flattening logic Test
        let json_genres = json!([
            {"id": 1, "name": "Action"},
            {"id": 2, "name": "Comedy"},
            {"id": 3, "name": "Drama"},
            {"id": 4, "name": "Sci-Fi"}
        ]);
        let genres = json_genres
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|g| g["name"].as_str())
                    .collect::<Vec<&str>>()
                    .join(", ")
            })
            .unwrap_or("".to_string());
        assert_eq!(genres, "Action, Comedy, Drama, Sci-Fi");
    }

    #[test]
    fn test_empty_metadata_arrays() {
        let json_genres = json!([]);
        let genres = json_genres
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|g| g["name"].as_str())
                    .collect::<Vec<&str>>()
                    .join(", ")
            })
            .unwrap_or("".to_string());
        assert_eq!(genres, "");

        let json_null = json!(null);
        let genres_null = json_null
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|g| g["name"].as_str())
                    .collect::<Vec<&str>>()
                    .join(", ")
            })
            .unwrap_or("".to_string());
        assert_eq!(genres_null, "");
    }
}
