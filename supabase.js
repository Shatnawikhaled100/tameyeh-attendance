const SUPABASE_URL = "https://ifvuwguywjrlrjwomptp.supabase.co";

const SUPABASE_ANON_KEY = "ضع_المفتاح_العام_الحالي_هنا";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

document.getElementById("connectionStatus").innerText =
  "تم تجهيز الاتصال";