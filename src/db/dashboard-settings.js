const db = require("../config/db");

async function getCountVisibility() {
  const result = await db.query(
    "SELECT show_registered_user_count FROM pf_dashboard_settings WHERE singleton_id = true"
  );
  return result.rows[0]?.show_registered_user_count === true;
}

async function setCountVisibility(visible) {
  await db.query(
    `INSERT INTO pf_dashboard_settings (singleton_id, show_registered_user_count)
     VALUES (true, $1)
     ON CONFLICT (singleton_id)
     DO UPDATE SET show_registered_user_count = EXCLUDED.show_registered_user_count`,
    [visible]
  );
}

module.exports = { getCountVisibility, setCountVisibility };
