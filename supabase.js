const SUPABASE_URL = "https://ifvuwguywjrlrjwomptp.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_IVcktzyaz-6vDQ2w_PnvjA_EY9U73wH";

window.supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);