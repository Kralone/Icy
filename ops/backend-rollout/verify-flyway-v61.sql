\set ON_ERROR_STOP on

BEGIN TRANSACTION READ ONLY;

DO $verify$
DECLARE
    applied_versions integer[];
    safe_admin_count integer;
    expected_fk_count integer;
BEGIN
    SELECT array_agg(version::integer ORDER BY version::integer)
    INTO applied_versions
    FROM public.flyway_schema_history
    WHERE success;

    IF applied_versions IS DISTINCT FROM ARRAY(SELECT generate_series(1, 61)) THEN
        RAISE EXCEPTION
            'Flyway history invalid: successful V1-V61 expected, got %',
            applied_versions;
    END IF;

    IF EXISTS (SELECT 1 FROM public.flyway_schema_history WHERE NOT success) THEN
        RAISE EXCEPTION 'Flyway history invalid: failed migration found';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.flyway_schema_history
        WHERE version = '31'
          AND description = 'consolidate catalog cutover'
          AND script = 'V31__consolidate_catalog_cutover.sql'
          AND success
    ) THEN
        RAISE EXCEPTION 'Flyway V31 metadata is invalid';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM core.users
        WHERE username = 'Kralone'
          AND discord_id = '190174996235026433'
          AND password = '$2a$10$7XQjzjP7aY0sIj5s3uJbcOsOL7W2PLRgfCJzfzTPd.eBoVRoZ8U6C'
    ) THEN
        RAISE EXCEPTION 'The exact public V2 credential is still present';
    END IF;

    SELECT count(DISTINCT u.id)
    INTO safe_admin_count
    FROM core.users u
    JOIN core.user_roles ur ON ur.user_id = u.id
    JOIN core.roles r ON r.id = ur.role_id
    WHERE r.name = 'ADMIN' AND u.active = true;

    IF safe_admin_count < 1 THEN
        RAISE EXCEPTION 'No active administrator remains after V31';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM events.events
        WHERE event_type IS NULL OR btrim(event_type) = ''
    ) THEN
        RAISE EXCEPTION 'V30 left an event without a usable event_type';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'events'
          AND table_name = 'events'
          AND column_name = 'event_type'
          AND is_nullable = 'NO'
    ) THEN
        RAISE EXCEPTION 'events.event_type is missing or still nullable after V30';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'events'
          AND table_name = 'events'
          AND column_name = 'type'
          AND is_nullable <> 'YES'
    ) THEN
        RAISE EXCEPTION 'legacy events.type is still NOT NULL after V30';
    END IF;

    IF to_regclass('catalog.sync_runs') IS NULL
       OR to_regclass('catalog.raw_records') IS NULL
       OR to_regclass('catalog.entries') IS NULL
       OR to_regclass('catalog.offers') IS NULL
       OR to_regclass('catalog.canonical_selections') IS NULL
       OR to_regclass('catalog.sync_conflicts') IS NULL
       OR to_regclass('catalog.sync_conflict_candidates') IS NULL
       OR to_regclass('catalog.sync_conflict_selections') IS NULL
       OR to_regclass('catalog.cargo_grids') IS NULL THEN
        RAISE EXCEPTION 'V31 catalog tables are incomplete';
    END IF;

    IF to_regclass('catalog.uk_catalog_sync_one_active_run') IS NULL
       OR to_regclass('catalog.uk_catalog_raw_source_dataset_external') IS NULL
       OR to_regclass('catalog.uk_catalog_entry_source_external') IS NULL
       OR to_regclass('catalog.uk_catalog_offer_source_external') IS NULL THEN
        RAISE EXCEPTION 'V31 catalog uniqueness guarantees are incomplete';
    END IF;

    IF to_regclass('fleet.ships') IS NOT NULL
       OR to_regclass('fleet.ship_sale_points') IS NOT NULL
       OR to_regclass('fleet.ship_cargo_grids') IS NOT NULL THEN
        RAISE EXCEPTION 'V31 legacy ship storage still exists';
    END IF;

    IF to_regclass('catalog.ship_compat') IS NULL
       OR to_regclass('catalog.ship_sale_point_compat') IS NULL
       OR to_regclass('catalog.ship_cargo_grid_compat') IS NULL THEN
        RAISE EXCEPTION 'V31 catalog compatibility views are incomplete';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM fleet.user_ships user_ship
        LEFT JOIN catalog.entries entry ON entry.id = user_ship.ship_id
        WHERE entry.id IS NULL
    ) OR EXISTS (
        SELECT 1
        FROM core.users app_user
        LEFT JOIN catalog.entries entry ON entry.id = app_user.favorite_ship_id
        WHERE app_user.favorite_ship_id IS NOT NULL
          AND entry.id IS NULL
    ) THEN
        RAISE EXCEPTION 'V31 catalog ship references are invalid';
    END IF;

    SELECT count(*)
    INTO expected_fk_count
    FROM pg_constraint
    WHERE contype = 'f'
      AND confrelid = 'catalog.entries'::regclass
      AND conname IN (
          'fk_user_ships_catalog_entry',
          'fk_user_favorite_catalog_entry'
      );

    -- V45 a supprimé mining.mining_sheet_ships et sa clé vers le catalogue : il en reste deux.
    IF expected_fk_count <> 2 THEN
        RAISE EXCEPTION 'V31 catalog ship foreign keys are incomplete: %/2', expected_fk_count;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.flyway_schema_history
        WHERE version = '32' AND success
          AND script = 'V32__interface_catalogue_and_publication.sql'
          AND description = 'interface catalogue and publication'
    ) THEN
        RAISE EXCEPTION 'Flyway V32 release metadata is invalid';
    END IF;

    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('news', 'cig_watch_entries', 'translation_status', 'character varying'),
            ('news', 'cig_watch_entries', 'auto_publish', 'boolean'),
            ('news', 'cig_watch_entries', 'processing_attempts', 'integer'),
            ('news', 'cig_watch_entries', 'next_retry_at', 'timestamp with time zone'),
            ('news', 'cig_watch_entries', 'last_error', 'character varying'),
            ('news', 'cig_watch_entries', 'news_id', 'bigint'),
            ('news', 'cig_watch_entries', 'delivery_status', 'character varying'),
            ('news', 'cig_watch_entries', 'delivery_attempts', 'integer'),
            ('news', 'cig_watch_entries', 'delivery_retry_at', 'timestamp with time zone'),
            ('news', 'cig_watch_fetch_state', 'source_id', 'bigint'),
            ('news', 'cig_watch_fetch_state', 'last_fetched_at', 'timestamp with time zone'),
            ('news', 'news', 'image_url', 'text'),
            ('catalog', 'wikelo_equipment_recipes', 'id', 'text'),
            ('catalog', 'wikelo_equipment_recipes', 'payload', 'jsonb'),
            ('catalog', 'wikelo_equipment_recipes', 'active', 'boolean'),
            ('catalog', 'wikelo_equipment_recipes', 'published_at', 'timestamp with time zone'),
            ('catalog', 'wikelo_equipment_recipes', 'last_seen_run_id', 'bigint'),
            ('catalog', 'ship_compat', 'ore_capacity', 'integer'),
            ('catalog', 'entries', 'source_image_url', 'text'),
            ('catalog', 'entries', 'source_image_is_fallback', 'boolean'),
            ('catalog', 'entries', 'image_override_url', 'text'),
            ('catalog', 'offers', 'source_entry_id', 'bigint'),
            ('catalog', 'offers', 'entry_override_id', 'bigint')
        ) AS expected(schema_name, table_name, column_name, data_type)
        WHERE NOT EXISTS (
            SELECT 1 FROM information_schema.columns actual
            WHERE actual.table_schema = expected.schema_name
              AND actual.table_name = expected.table_name
              AND actual.column_name = expected.column_name
              AND actual.data_type = expected.data_type
        )
    ) THEN
        RAISE EXCEPTION 'V32 publication, recipes or catalog columns are incomplete';
    END IF;

    IF to_regclass('news.idx_cig_watch_retry') IS NULL
       OR to_regclass('catalog.catalog_offers_unassociated_idx') IS NULL THEN
        RAISE EXCEPTION 'V32 retry or unassociated-offer index is missing';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
        WHERE conrelid = 'news.cig_watch_entries'::regclass AND contype = 'u'
          AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
              WHERE attrelid = 'news.cig_watch_entries'::regclass AND attname = 'news_id')])
       OR NOT EXISTS (SELECT 1 FROM pg_constraint
        WHERE conrelid = 'news.cig_watch_entries'::regclass AND contype = 'f'
          AND confrelid = 'news.news'::regclass AND confdeltype = 'n'
          AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
              WHERE attrelid = 'news.cig_watch_entries'::regclass AND attname = 'news_id')]) THEN
        RAISE EXCEPTION 'V32 news publication uniqueness or foreign key is missing';
    END IF;

    IF (SELECT count(*) FROM pg_constraint
        WHERE conrelid = 'catalog.offers'::regclass AND contype = 'f'
          AND confrelid = 'catalog.entries'::regclass AND confdeltype = 'n'
          AND conkey IN (
            ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'catalog.offers'::regclass AND attname = 'source_entry_id')],
            ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'catalog.offers'::regclass AND attname = 'entry_override_id')]
          )) <> 2 THEN
        RAISE EXCEPTION 'V32 persistent offer correction foreign keys are incomplete';
    END IF;
    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('33', 'V33__resources_catalogue.sql')
        ) expected(version, script)
        WHERE NOT EXISTS (SELECT 1 FROM public.flyway_schema_history actual
            WHERE actual.version=expected.version AND actual.script=expected.script AND actual.success)
    ) THEN RAISE EXCEPTION 'V33 migration metadata incomplete'; END IF;

    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('utils','uex_dataset_cache','game_version','character varying')
        ) expected(schema_name, table_name, column_name, data_type)
        WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns actual
            WHERE actual.table_schema=expected.schema_name AND actual.table_name=expected.table_name
              AND actual.column_name=expected.column_name AND actual.data_type=expected.data_type
              AND actual.is_nullable='YES')
    ) THEN RAISE EXCEPTION 'Resource provenance columns incomplete'; END IF;

    -- V56 : l'ancien import JSON des zones de minage (relevés Regolith) est retiré avec ses deux tables.
    IF to_regclass('public.ore_locations') IS NOT NULL OR to_regclass('public.ore_location_ores') IS NOT NULL
    THEN RAISE EXCEPTION 'V56 left the imported ore location tables in place'; END IF;

    IF to_regclass('content_guides') IS NULL THEN RAISE EXCEPTION 'V38 guides table is missing'; END IF;

    IF to_regclass('utils.idx_uex_dataset_cache_game_version') IS NULL THEN
        RAISE EXCEPTION 'UEX game version index missing';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='catalog.entries'::regclass
        AND conname='chk_catalog_entry_family' AND convalidated AND pg_get_constraintdef(oid) LIKE '%COMMODITY%')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='catalog.sync_runs'::regclass
        AND conname='chk_catalog_sync_scope' AND convalidated AND pg_get_constraintdef(oid) LIKE '%COMMODITIES%')
    THEN RAISE EXCEPTION 'Commodity catalog constraints incomplete'; END IF;

    -- Scripts et checksums exacts des migrations V31-V61 : une différence signifie un autre historique que celui livré.
    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('31', 'V31__consolidate_catalog_cutover.sql', -300817490),
            ('32', 'V32__interface_catalogue_and_publication.sql', -690618010),
            ('33', 'V33__resources_catalogue.sql', 377288752),
            ('34', 'V34__reserved_catalog_publication.sql', -2050203164),
            ('35', 'V35__reserved_vehicle_capacity.sql', -1663610715),
            ('36', 'V36__reserved_ore_capacity.sql', -1208351898),
            ('37', 'V37__reserved_market_offers.sql', -1360973273),
            ('38', 'V38__create_guides.sql', -573804006),
            ('39', 'V39__wikelo_api_recipes.sql', -1685638562),
            ('40', 'V40__create_operations_foundation.sql', 822361650),
            ('41', 'V41__create_operation_organisation.sql', -1198385798),
            ('42', 'V42__create_operation_fleet.sql', 510170657),
            ('43', 'V43__create_operation_crews.sql', 229862348),
            ('44', 'V44__link_crews_to_presets.sql', -484515197),
            ('45', 'V45__mining_sessions_v3.sql', -554780235),
            ('46', 'V46__create_goal_members.sql', 1218426980),
            ('47', 'V47__create_user_tutorials.sql', 2032996675),
            ('48', 'V48__create_guild_bank.sql', -948273531),
            ('49', 'V49__create_user_availability.sql', 1842482513),
            ('50', 'V50__add_user_specialty.sql', -1665097397),
            ('51', 'V51__member_activity_and_direct_messages.sql', -1941182759),
            ('52', 'V52__create_member_warnings.sql', 1482065398),
            ('53', 'V53__salvage_sessions.sql', 909741628),
            ('54', 'V54__archive_event_types.sql', -1218671795),
            ('55', 'V55__event_multiple_poles.sql', -609181922),
            ('56', 'V56__drop_imported_ore_locations.sql', 1345021629),
            ('57', 'V57__retention_dates.sql', 1467913175),
            ('58', 'V58__bank_withdrawal_approval.sql', 609306800),
            ('59', 'V59__goal_dashboard_expanded.sql', -216278228),
            ('60', 'V60__user_craft_lists.sql', -1375246456),
            ('61', 'V61__companion_oauth2_authorization.sql', 2063585069)
        ) expected(version, script, checksum)
        WHERE NOT EXISTS (SELECT 1 FROM public.flyway_schema_history actual
            WHERE actual.version = expected.version AND actual.script = expected.script
              AND actual.checksum = expected.checksum AND actual.success)
    ) THEN RAISE EXCEPTION 'Flyway V31-V61 scripts or checksums differ from the delivered migrations'; END IF;

    -- V39 : les offres Wikelo viennent de l'API ; l'ancienne colonne a disparu et chaque offre porte sa mission et sa récompense.
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'utils' AND table_name = 'wikelo_ships' AND column_name = 'source_sheet')
       OR (SELECT count(*) FROM information_schema.columns
           WHERE table_schema = 'utils' AND table_name = 'wikelo_ships' AND is_nullable = 'NO'
             AND column_name IN ('source_version', 'mission_id', 'reward_uuid')) <> 3
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'utils.wikelo_ships'::regclass
                      AND conname = 'wikelo_ships_contract_reward_key' AND contype = 'u')
    THEN RAISE EXCEPTION 'V39 Wikelo offer structure is incomplete'; END IF;

    -- V40 : type d'activité des événements, table des opérations et ses deux garde-fous.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'events' AND table_name = 'events' AND column_name = 'activity_type'
                     AND is_nullable = 'NO' AND column_default LIKE '%EVENT%')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.events'::regclass
                      AND conname = 'events_activity_type_ck' AND convalidated)
       OR to_regclass('events.operations') IS NULL
       OR (SELECT count(*) FROM pg_trigger
           WHERE NOT tgisinternal AND tgenabled = 'O'
             AND ((tgrelid = 'events.operations'::regclass AND tgname = 'operations_activity_type_guard')
               OR (tgrelid = 'events.events'::regclass AND tgname = 'events_activity_type_guard'))) <> 2
    THEN RAISE EXCEPTION 'V40 operations foundation is incomplete'; END IF;

    -- Aucun événement existant n'a changé de nature, et toute opération repose sur un événement de type OPERATION.
    IF EXISTS (SELECT 1 FROM events.events WHERE activity_type NOT IN ('EVENT', 'OPERATION'))
       OR EXISTS (SELECT 1 FROM events.operations o JOIN events.events e ON e.id = o.event_id WHERE e.activity_type <> 'OPERATION')
       OR EXISTS (SELECT 1 FROM events.events e WHERE e.activity_type = 'OPERATION'
                  AND NOT EXISTS (SELECT 1 FROM events.operations o WHERE o.event_id = e.id))
    THEN RAISE EXCEPTION 'V40 activity types are inconsistent'; END IF;

    -- V41 à V43 : organisation, flotte, équipages.
    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('operation_groups'), ('operation_assignments'), ('operation_assignment_requests'),
            ('operation_ship_requirements'), ('operation_ship_proposals'),
            ('operation_group_positions'), ('operation_crew_presets'), ('operation_crew_preset_positions')
        ) expected(table_name)
        WHERE to_regclass('events.' || expected.table_name) IS NULL
    ) THEN RAISE EXCEPTION 'V41-V43 operation tables are incomplete'; END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'events'
                   AND indexname = 'operation_assignment_request_one_pending'
                   AND indexdef LIKE 'CREATE UNIQUE INDEX%' AND indexdef LIKE '%PENDING%')
       OR EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'operation_assignment_request_one_active')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.operation_assignments'::regclass
                      AND conname = 'operation_assignment_user_uk' AND contype = 'u')
    THEN RAISE EXCEPTION 'V41 assignment uniqueness guarantees are incomplete'; END IF;

    IF (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'events' AND (table_name, column_name) IN (
            ('operation_ship_proposals', 'requirement_id'), ('operation_ship_proposals', 'pilot_user_id'),
            ('operation_groups', 'kind'), ('operation_groups', 'position_mode'),
            ('operation_groups', 'ship_model_id'), ('operation_assignments', 'position_id'))) <> 6
       OR EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
                  WHERE n.nspname = 'events' AND NOT c.convalidated)
    THEN RAISE EXCEPTION 'V42-V43 fleet or crew structure is incomplete'; END IF;

    -- V44 : lien facultatif d'un équipage vers son preset, mis à NULL si le preset disparaît.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'events' AND table_name = 'operation_groups' AND column_name = 'crew_preset_id' AND is_nullable = 'YES')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
                      WHERE n.nspname = 'events' AND t.relname = 'operation_groups' AND c.contype = 'f' AND c.confdeltype = 'n'
                        AND c.confrelid = 'events.operation_crew_presets'::regclass)
       OR NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'events' AND indexname = 'operation_groups_crew_preset_idx')
    THEN RAISE EXCEPTION 'V44 crew preset link is incomplete'; END IF;

    -- V45 : fiches de minage V3. Les tables V1 ont disparu, les couches session et minage sont complètes.
    IF to_regclass('mining.mining_sheets') IS NOT NULL OR to_regclass('mining.mining_sheet_members') IS NOT NULL
       OR to_regclass('mining.mining_sheet_jobs') IS NOT NULL OR to_regclass('mining.mining_sheet_job_ores') IS NOT NULL
       OR to_regclass('mining.mining_sheet_ships') IS NOT NULL OR to_regclass('mining.mining_sheet_sales') IS NOT NULL
    THEN RAISE EXCEPTION 'V45 left V1 mining sheet tables in place'; END IF;

    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('session.sheets'), ('session.participants'), ('session.expenses'), ('session.sales'),
            ('session.settlements'), ('session.settlement_shares'), ('session.settlement_transfers'), ('session.history'),
            ('mining.refinery_orders'), ('mining.refinery_order_lines'), ('mining.sale_lines')
        ) expected(table_name)
        WHERE to_regclass(expected.table_name) IS NULL
    ) THEN RAISE EXCEPTION 'V45 mining session tables are incomplete'; END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'session' AND indexname = 'session_settlements_one_current'
                   AND indexdef LIKE 'CREATE UNIQUE INDEX%' AND indexdef LIKE '%cancelled_at IS NULL%')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'session.sheets'::regclass AND contype = 'f'
                      AND confrelid = 'events.operations'::regclass AND confdeltype = 'n')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'session.sheets'::regclass AND contype = 'u')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'events' AND table_name = 'operations' AND column_name = 'mining_session'
                        AND data_type = 'boolean' AND is_nullable = 'NO')
       OR EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
                  WHERE n.nspname IN ('session', 'mining') AND NOT c.convalidated)
    THEN RAISE EXCEPTION 'V45 mining session guarantees are incomplete'; END IF;

    -- V46 : participants déclarés d'un objectif, un seul par joueur, supprimés avec l'objectif ou le joueur.
    IF to_regclass('goals.goal_members') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'goals.goal_members'::regclass
                      AND conname = 'uq_goal_members_goal_user' AND contype = 'u')
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'goals.goal_members'::regclass
           AND contype = 'f' AND confdeltype = 'c'
           AND confrelid IN ('goals.goals'::regclass, 'core.users'::regclass)) <> 2
       OR to_regclass('goals.idx_goal_members_user_id') IS NULL
    THEN RAISE EXCEPTION 'V46 goal members structure is incomplete'; END IF;

    -- V47 : tutoriels vus par joueur, une ligne par tutoriel, supprimée avec le joueur.
    IF to_regclass('core.user_tutorials') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.user_tutorials'::regclass
                      AND conname = 'pk_user_tutorials' AND contype = 'p')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.user_tutorials'::regclass
                      AND contype = 'f' AND confdeltype = 'c' AND confrelid = 'core.users'::regclass)
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'core.user_tutorials'::regclass
           AND conname IN ('ck_user_tutorials_status', 'ck_user_tutorials_version') AND convalidated) <> 2
    THEN RAISE EXCEPTION 'V47 user tutorials structure is incomplete'; END IF;

    -- V48 : banque, fonction Trésorier, projets et journal des mouvements avec ses garde-fous.
    IF NOT EXISTS (SELECT 1 FROM core.roles WHERE name = 'TRESORIER')
       OR to_regclass('bank.projects') IS NULL
       OR to_regclass('bank.entries') IS NULL
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'bank.projects'::regclass
           AND conname IN ('ck_bank_projects_status', 'ck_bank_projects_target') AND convalidated) <> 2
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'bank.entries'::regclass
           AND conname IN ('ck_bank_entries_kind', 'ck_bank_entries_amount',
                           'ck_bank_entries_player', 'ck_bank_entries_cancel') AND convalidated) <> 4
       -- Quatre clés étrangères en V48, une cinquième (decided_by) ajoutée par V58.
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'bank.entries'::regclass AND contype = 'f') <> 5
       OR to_regclass('bank.idx_bank_entries_occurred_on') IS NULL
       OR to_regclass('bank.idx_bank_entries_user_id') IS NULL
       OR to_regclass('bank.idx_bank_entries_project_id') IS NULL
    THEN RAISE EXCEPTION 'V48 guild bank structure is incomplete'; END IF;

    -- V49 : disponibilités habituelles, une ligne par créneau, supprimées avec le joueur.
    IF to_regclass('core.user_availability') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.user_availability'::regclass
                      AND conname = 'pk_user_availability' AND contype = 'p')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.user_availability'::regclass
                      AND contype = 'f' AND confdeltype = 'c' AND confrelid = 'core.users'::regclass)
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'core.user_availability'::regclass
           AND conname IN ('ck_user_availability_day', 'ck_user_availability_period') AND convalidated) <> 2
    THEN RAISE EXCEPTION 'V49 user availability structure is incomplete'; END IF;

    -- V50 : pôle des Spécialistes, colonne facultative limitée aux trois pôles.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'users'
                   AND column_name = 'specialty' AND data_type = 'character varying'
                   AND character_maximum_length = 16 AND is_nullable = 'YES')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.users'::regclass
                      AND conname = 'ck_users_specialty' AND contype = 'c' AND convalidated)
       OR EXISTS (SELECT 1 FROM core.users WHERE specialty IS NOT NULL
                  AND specialty NOT IN ('LOGISTIQUE', 'MILITAIRE', 'INDUSTRIE'))
    THEN RAISE EXCEPTION 'V50 user specialty structure is incomplete'; END IF;

    -- V50 : aucun Spécialiste sans pôle ; ceux nommés avant cette version sont repassés Ingénieur.
    IF EXISTS (SELECT 1 FROM core.user_roles ur
               JOIN core.roles r ON r.id = ur.role_id AND r.name = 'SPECIALISTE'
               JOIN core.users u ON u.id = ur.user_id
               WHERE u.specialty IS NULL)
    THEN RAISE EXCEPTION 'V50 left a Specialist without a pole'; END IF;

    -- V50 : actualités des pôles, limitées aux trois pôles ; l'auteur supprimé laisse l'actualité en place.
    IF to_regclass('core.pole_news') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.pole_news'::regclass
                      AND conname = 'ck_pole_news_pole' AND contype = 'c' AND convalidated)
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.pole_news'::regclass
                      AND contype = 'f' AND confdeltype = 'n' AND confrelid = 'core.users'::regclass)
       OR to_regclass('core.idx_pole_news_pole_created_at') IS NULL
    THEN RAISE EXCEPTION 'V50 pole news structure is incomplete'; END IF;

    -- V50 : pôle facultatif d'un événement ou d'une opération, limité aux trois pôles.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'events' AND table_name = 'events'
                   AND column_name = 'pole' AND data_type = 'character varying'
                   AND character_maximum_length = 16 AND is_nullable = 'YES')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.events'::regclass
                      AND conname = 'ck_events_pole' AND contype = 'c' AND convalidated)
       OR to_regclass('events.idx_events_pole_end') IS NULL
    THEN RAISE EXCEPTION 'V50 event pole structure is incomplete'; END IF;

    -- V50 : pôle facultatif d'un objectif principal, limité aux trois pôles ; une étape n'en porte pas.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'goals' AND table_name = 'goals'
                   AND column_name = 'pole' AND data_type = 'character varying'
                   AND character_maximum_length = 16 AND is_nullable = 'YES')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'goals.goals'::regclass
                      AND conname = 'ck_goals_pole' AND contype = 'c' AND convalidated)
       OR to_regclass('goals.idx_goals_pole') IS NULL
    THEN RAISE EXCEPTION 'V50 goal pole structure is incomplete'; END IF;

    -- V51 : messages privés du bot, suivi d'activité des membres, modèles de messages et campagnes de rappel.
    IF to_regclass('core.direct_messages') IS NULL
       OR to_regclass('core.member_activity_settings') IS NULL
       OR to_regclass('core.member_follow_up') IS NULL
       OR to_regclass('core.message_templates') IS NULL
       OR to_regclass('core.reminder_campaigns') IS NULL
       OR to_regclass('core.member_reminders') IS NULL
       OR to_regclass('core.idx_direct_messages_pending') IS NULL
       OR to_regclass('core.idx_member_reminders_delivery') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.direct_messages'::regclass
                      AND conname = 'ck_direct_messages_status' AND contype = 'c' AND convalidated)
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.member_reminders'::regclass
                      AND conname = 'uq_member_reminders_campaign_user' AND contype = 'u')
       OR (SELECT count(*) FROM core.member_activity_settings) <> 1
       OR NOT EXISTS (SELECT 1 FROM core.message_templates WHERE code = 'RAPPEL_INACTIVITE')
    THEN RAISE EXCEPTION 'V51 member activity and direct messages structure is incomplete'; END IF;

    -- V52 : avertissements disciplinaires et décisions des Directeurs au seuil.
    IF to_regclass('core.member_warnings') IS NULL
       OR to_regclass('core.member_sanctions') IS NULL
       OR to_regclass('core.uq_member_warnings_delivery') IS NULL
       OR to_regclass('core.uq_member_sanctions_delivery') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'member_warnings'
                      AND column_name = 'rank' AND data_type = 'integer' AND is_nullable = 'NO')
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'core.member_warnings'::regclass
           AND conname IN ('ck_member_warnings_category', 'ck_member_warnings_rank', 'ck_member_warnings_dm_status') AND convalidated) <> 3
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'core.member_sanctions'::regclass
           AND conname IN ('ck_member_sanctions_decision', 'ck_member_sanctions_dm_status') AND convalidated) <> 2
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.member_warnings'::regclass
                      AND contype = 'f' AND confdeltype = 'c' AND confrelid = 'core.users'::regclass)
    THEN RAISE EXCEPTION 'V52 member warnings structure is incomplete'; END IF;

    -- V53 : fiches de salvage. Une fiche est de minage ou de salvage, un lot de cargo est un ordre de raffinage ou une
    -- cargaison, la qualité d'une ligne est facultative (le salvage n'en a pas), deux frais en plus, et une opération
    -- porte au plus une des deux options de session.
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'session.sheets'::regclass AND conname = 'session_sheets_activity_ck'
                   AND convalidated AND pg_get_constraintdef(oid) LIKE '%SALVAGE%')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'session.expenses'::regclass AND conname = 'session_expenses_kind_ck'
                      AND convalidated AND pg_get_constraintdef(oid) LIKE '%CLAIM%' AND pg_get_constraintdef(oid) LIKE '%RENTAL%')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'mining' AND table_name = 'refinery_orders'
                      AND column_name = 'kind' AND is_nullable = 'NO')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'mining.refinery_orders'::regclass AND conname = 'mining_refinery_orders_kind_ck'
                      AND convalidated AND pg_get_constraintdef(oid) LIKE '%HAUL%')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'mining' AND table_name = 'refinery_order_lines'
                      AND column_name = 'quality' AND is_nullable = 'YES')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'events' AND table_name = 'operations'
                      AND column_name = 'salvage_session' AND data_type = 'boolean' AND is_nullable = 'NO')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.operations'::regclass AND conname = 'operations_one_session_kind_ck'
                      AND convalidated)
    THEN RAISE EXCEPTION 'V53 salvage sessions structure is incomplete'; END IF;

    -- V53 est additive : les lots existants sont des ordres de raffinage, aucune ligne de minerai n'a perdu sa qualité.
    IF EXISTS (SELECT 1 FROM mining.refinery_order_lines l JOIN mining.refinery_orders o ON o.id = l.order_id
               JOIN session.sheets s ON s.id = o.sheet_id WHERE s.activity = 'MINING' AND l.quality IS NULL)
    THEN RAISE EXCEPTION 'V53 left a mining refinery line without quality'; END IF;

    -- V54 : un type d'événement encore utilisé s'archive au lieu d'être supprimé. Colonne additive, faux par défaut.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'events' AND table_name = 'event_types'
                   AND column_name = 'archived' AND data_type = 'boolean' AND is_nullable = 'NO'
                   AND column_default ILIKE 'false%')
    THEN RAISE EXCEPTION 'V54 event types archive structure is incomplete'; END IF;

    -- V55 : une opération ou un événement peut être rattaché à plusieurs pôles (table additive).
    IF to_regclass('events.event_poles') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'events' AND table_name = 'event_poles'
                      AND column_name = 'event_id' AND data_type = 'uuid' AND is_nullable = 'NO')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'events' AND table_name = 'event_poles'
                      AND column_name = 'pole' AND is_nullable = 'NO')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.event_poles'::regclass AND contype = 'p')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.event_poles'::regclass AND contype = 'f'
                      AND confrelid = 'events.events'::regclass AND confdeltype = 'c')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'events.event_poles'::regclass
                      AND conname = 'ck_event_poles_pole' AND convalidated)
       OR to_regclass('events.idx_event_poles_pole') IS NULL
    THEN RAISE EXCEPTION 'V55 event poles structure is incomplete'; END IF;

    -- La colonne events.pole est conservée : chaque pôle encore renseigné a son rattachement dans events.event_poles.
    IF EXISTS (SELECT 1 FROM events.events e WHERE e.pole IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM events.event_poles p WHERE p.event_id = e.id AND p.pole = e.pole))
    THEN RAISE EXCEPTION 'V55 left an event pole without its event_poles row'; END IF;

    -- V57 : dates utilisées par la purge de conservation, triggers qui les tiennent, journal des effacements.
    IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'users'
        AND column_name IN ('deactivated_at', 'anonymized_at', 'temp_password_issued_at')) <> 3
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'recruitment'
                      AND table_name = 'recruitment' AND column_name = 'decided_at')
       OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'core.users'::regclass
                      AND tgname = 'trg_users_deactivated_at' AND NOT tgisinternal)
       OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'recruitment.recruitment'::regclass
                      AND tgname = 'trg_recruitment_decided_at' AND NOT tgisinternal)
       OR to_regclass('core.erasure_log') IS NULL
    THEN RAISE EXCEPTION 'V57 retention structure is incomplete'; END IF;
    -- V58 : une sortie de la banque attend l'approbation d'un officier ; les mouvements déjà saisis sont confirmés.
    IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'bank' AND table_name = 'entries'
        AND column_name IN ('status', 'decided_by', 'decided_at', 'decision_note')) <> 4
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'bank' AND table_name = 'entries'
                      AND column_name = 'status' AND is_nullable = 'NO' AND column_default LIKE '%CONFIRMED%')
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'bank.entries'::regclass
           AND conname IN ('ck_bank_entries_status', 'ck_bank_entries_decision',
                           'ck_bank_entries_no_self_approval', 'ck_bank_entries_cancel_confirmed') AND convalidated) <> 4
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'bank.entries'::regclass AND contype = 'f'
                      AND confrelid = 'core.users'::regclass
                      AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'bank.entries'::regclass AND attname = 'decided_by')])
       OR to_regclass('bank.idx_bank_entries_pending') IS NULL
    THEN RAISE EXCEPTION 'V58 bank approval structure is incomplete'; END IF;

    -- Personne n'a approuvé sa propre sortie ni l'argent qui lui était destiné.
    IF EXISTS (SELECT 1 FROM bank.entries WHERE status <> 'WITHDRAWN' AND decided_by IS NOT NULL
               AND (decided_by = recorded_by OR decided_by = user_id))
    THEN RAISE EXCEPTION 'V58 found a self-approved bank entry'; END IF;

    -- V59 : l'objectif épinglé porte son réglage « détails dépliés par défaut » ; replié pour les objectifs existants.
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'goals' AND table_name = 'goals'
                   AND column_name = 'dashboard_expanded' AND data_type = 'boolean'
                   AND is_nullable = 'NO' AND column_default = 'false')
    THEN RAISE EXCEPTION 'V59 goals.dashboard_expanded is missing or not a NOT NULL boolean defaulting to false'; END IF;

    -- V60 : liste de fabrication enregistrée sur le compte, une ligne par membre, supprimée avec lui.
    IF to_regclass('core.user_craft_lists') IS NULL
       OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'user_craft_lists'
           AND column_name IN ('entries', 'choices', 'gathered') AND data_type = 'jsonb' AND is_nullable = 'NO') <> 3
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'user_craft_lists'
                      AND column_name = 'version' AND data_type = 'bigint' AND is_nullable = 'NO' AND column_default = '0')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.user_craft_lists'::regclass AND contype = 'p'
                      AND conname = 'pk_user_craft_lists')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'core.user_craft_lists'::regclass AND contype = 'f'
                      AND confrelid = 'core.users'::regclass AND confdeltype = 'c')
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'core.user_craft_lists'::regclass
           AND conname IN ('ck_user_craft_lists_entries', 'ck_user_craft_lists_choices',
                           'ck_user_craft_lists_gathered', 'ck_user_craft_lists_version') AND convalidated) <> 4
    THEN RAISE EXCEPTION 'V60 core.user_craft_lists is missing or incomplete'; END IF;

    -- V61 : sessions d'Icy Companion tenues par l'émetteur OAuth2 (table au nom imposé par Spring, schéma public).
    IF to_regclass('public.oauth2_authorization') IS NULL
       OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'oauth2_authorization'
           AND column_name IN ('id', 'registered_client_id', 'principal_name', 'authorization_grant_type')
           AND is_nullable = 'NO') <> 4
       OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'oauth2_authorization'
           AND column_name IN ('access_token_expires_at', 'refresh_token_expires_at', 'authorization_code_expires_at')
           AND data_type = 'timestamp with time zone') <> 3
       OR to_regclass('public.idx_oauth2_authorization_principal') IS NULL
    THEN RAISE EXCEPTION 'V61 public.oauth2_authorization is missing or incomplete'; END IF;
END
$verify$;

SELECT 'FLYWAY_V61_PRODUCTION_OK' AS result;

ROLLBACK;
