document.addEventListener("DOMContentLoaded", function () {
  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const employeeNumber = document.getElementById("employeeNumber");
  const password = document.getElementById("password");
  const loginBox = document.querySelector(".login");

  function showMessage(message, color = "red") {
    status.textContent = message;
    status.style.color = color;
  }

  if (!form || !employeeNumber || !password || !status) {
    alert("يوجد خطأ في عناصر صفحة تسجيل الدخول");
    return;
  }

  if (
    typeof window.supabaseClient === "undefined" &&
    typeof supabaseClient === "undefined"
  ) {
    showMessage("فشل الاتصال بقاعدة البيانات");
    return;
  }

  const db =
    window.supabaseClient ||
    supabaseClient;

  showMessage("تم تجهيز الاتصال بقاعدة البيانات", "green");

  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    try {
      const number = employeeNumber.value.trim();
      const pass = password.value;

      if (!number || !pass) {
        showMessage("أدخل الرقم الوظيفي وكلمة المرور");
        return;
      }

      showMessage("جاري تسجيل الدخول...", "#26364a");

      if (number !== "1994") {
        throw new Error("الرقم الوظيفي غير مسجل");
      }

      const { data, error } = await db.auth.signInWithPassword({
        email: "Shatnawikhaled100@gmail.com",
        password: pass
      });

      if (error) throw error;

      const { data: employee, error: profileError } = await db
        .from("employees")
        .select("*")
        .eq("id", data.user.id)
        .single();

      if (profileError) {
        await db.auth.signOut();
        throw profileError;
      }

      if (!employee.is_active) {
        await db.auth.signOut();
        throw new Error("حساب الموظف غير مفعل");
      }

      loginBox.innerHTML = `
        <h1>أهلاً ${employee.full_name || "بالمدير"}</h1>
        <h3>نظام الحضور والانصراف</h3>
        <p>الرقم الوظيفي: ${employee.employee_number}</p>
        <p>الفرع: ${employee.branch_name || "غير محدد"}</p>
        <p style="color:green">تم تسجيل الدخول بنجاح</p>
      `;

    } catch (error) {
      showMessage("تعذر تسجيل الدخول: " + error.message, "red");
      console.error("Login Error:", error);
    }
  });
});