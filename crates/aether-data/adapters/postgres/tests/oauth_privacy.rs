use aether_data_contracts::repository::users::PRIVACY_POLICY_REQUIRED;
use aether_data_postgres::{DataLayerError, SqlxUserReadRepository, POSTGRES_MIGRATOR};
use chrono::Utc;
use futures_util::FutureExt;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use std::time::Duration;

#[tokio::test]
#[ignore = "requires AETHER_TEST_DATABASE_URL with temporary database creation"]
async fn oauth_registration_waits_for_policy_changes_before_inserting() {
    let options = std::env::var("AETHER_TEST_DATABASE_URL")
        .unwrap()
        .parse::<PgConnectOptions>()
        .unwrap();
    let admin = PgPoolOptions::new()
        .connect_with(options.clone())
        .await
        .unwrap();
    let database = format!("oauth_policy_{}", uuid::Uuid::new_v4().simple());
    sqlx::query(&format!("CREATE DATABASE {database}"))
        .execute(&admin)
        .await
        .unwrap();
    let outcome = std::panic::AssertUnwindSafe(async {
        let pool = PgPoolOptions::new().connect_with(options.database(&database)).await.unwrap();
        POSTGRES_MIGRATOR.run(&pool).await.unwrap();
        let users = SqlxUserReadRepository::new(pool.clone());
        let create = |version| users.create_oauth_auth_user(
            None, false, "policy_user".into(), Utc::now(), version,
        );
        for (version, accepted) in [("v1", None), ("v2", Some("v1"))] {
            let mut writer = pool.begin().await.unwrap();
            sqlx::query(
                "INSERT INTO system_configs (id, key, value, created_at, updated_at) VALUES
                 ('enabled', 'registration_privacy_policy_enabled', 'true', NOW(), NOW()),
                 ('version', 'registration_privacy_policy_version', to_json($1::text), NOW(), NOW())
                 ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            ).bind(version).execute(&mut *writer).await.unwrap();
            let pending = create(accepted);
            tokio::pin!(pending);
            // Wait for the actual lock conflict instead of relying on a sleep.
            let wait_for_lock = async {
                while !sqlx::query_scalar::<_, bool>(
                    "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted
                     AND relation = 'system_configs'::regclass
                     AND database = (SELECT oid FROM pg_database WHERE datname = current_database()))",
                ).fetch_one(&mut *writer).await.unwrap() {
                    tokio::task::yield_now().await;
                }
            };
            tokio::select! {
                result = &mut pending => panic!("registration finished before policy commit: {result:?}"),
                result = tokio::time::timeout(Duration::from_secs(5), wait_for_lock) => result.unwrap(),
            }
            writer.commit().await.unwrap();
            assert!(matches!(pending.await, Err(DataLayerError::InvalidInput(code)) if code == PRIVACY_POLICY_REQUIRED));
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE username='policy_user'")
                .fetch_one(&pool).await.unwrap();
            assert_eq!(count, 0);
        }
        let user = create(Some("v2")).await.unwrap().unwrap();
        let stored: (String, bool) = sqlx::query_as(
            "SELECT privacy_policy_accepted_version, privacy_policy_accepted_at IS NOT NULL
             FROM users WHERE id = $1",
        ).bind(user.id).fetch_one(&pool).await.unwrap();
        assert_eq!(stored, ("v2".into(), true));
        pool.close().await;
    }).catch_unwind().await;
    sqlx::query(&format!("DROP DATABASE {database} WITH (FORCE)"))
        .execute(&admin)
        .await
        .unwrap();
    if let Err(error) = outcome {
        std::panic::resume_unwind(error);
    }
}
