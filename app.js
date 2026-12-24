
document.addEventListener("DOMContentLoaded", function () {
  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const employeeNumber = document.getElementById("employeeNumber");
  const password = document.getElementById("password");
  const loginBox = document.querySelector(".login");
  const loginButton = document.getElementById("loginButton");
  const forgotButton = document.getElementById("forgotPassword");

  function showMessage(message, color = "red") {
    status.textContent = message;
    status.style.color = color;
  }

  const db = window.supabaseClient;

  if (!db) {
    showMessage("فشل تحميل الاتصال بقاعدة البيانات");
    return;
  }

  showMessage("تم تجهيز الاتصال بقاعدة البيانات", "green");

  // نسيت كلمة المرور
  forgotButton.addEventListener("click", async function () {
    try {
      forgotButton.disabled = true;
      showMessage("جاري إرسال رابط الاستعادة...", "#26364a");

      const { error } = await db.auth.resetPasswordForEmail(
        "Shatnawikhaled100@gmail.com",
        {
          redirectTo: "https://shatnawikhaled100.github.io/tameyeh-attendance/reset-password.html"
        }
      );

      if (error) throw error;

      showMessage(
        "تم إرسال رابط الاستعادة. افحص بريدك الإلكتروني.",
        "green"
      );

    } catch (error) {
      console.error(error);
      showMessage("تعذر إرسال الرابط: " + error.message);
    } finally {
      forgotButton.disabled = false;
    }
  });

  // تسجيل الدخول
  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    const number = employeeNumber.value.trim();
    const pass = password.value;

    if (!number || !pass) {
      showMessage("أدخل الرقم الوظيفي وكلمة المرور");
      return;
    }

    if (number !== "1994") {
      showMessage("الرقم الوظيفي غير مسجل");
      return;
    }

    try {
      loginButton.disabled = true;
      loginButton.textContent = "جاري تسجيل الدخول...";
      showMessage("جاري التحقق من البيانات...", "#26364a");

      const result = await db.auth.signInWithPassword({
        email: "Shatnawikhaled100@gmail.com",
        password: pass
      });

      if (result.error) throw result.error;

      const user = result.data.user;

      const profile = await db
        .from("employees")
        .select("id, employee_number, full_name, branch_name, is_active")
        .eq("id", user.id)
        .single();

      if (profile.error) {
        await db.auth.signOut();
        throw profile.error;
      }

      const employee = profile.data;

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
      console.error("Login Error:", error);
      showMessage("تعذر تسجيل الدخول: " + error.message);
      loginButton.disabled = false;
      loginButton.textContent = "تسجيل الدخول";
    }
  });
});
