
document.addEventListener("DOMContentLoaded", function () {
  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const employeeNumber = document.getElementById("employeeNumber");
  const password = document.getElementById("password");
  const loginBox = document.querySelector(".login");
  const loginButton = document.getElementById("loginButton");

  function showMessage(message, color = "red") {
    status.textContent = message;
    status.style.color = color;
  }

  if (!form || !employeeNumber || !password || !status || !loginBox) {
    alert("خطأ في عناصر صفحة تسجيل الدخول");
    return;
  }

  const db = window.supabaseClient;

  if (!db) {
    showMessage("فشل تحميل الاتصال بقاعدة البيانات");
    return;
  }

  showMessage("تم تجهيز الاتصال بقاعدة البيانات", "green");

  // إنشاء رابط نسيت كلمة المرور
  const forgotPassword = document.createElement("button");
  forgotPassword.type = "button";
  forgotPassword.textContent = "نسيت كلمة المرور؟";
  forgotPassword.style.cssText = `
    display:block;
    width:100%;
    margin-top:12px;
    padding:12px;
    background:#ffffff;
    color:#198754;
    border:1px solid #198754;
    border-radius:8px;
    font-size:15px;
    cursor:pointer;
  `;

  form.appendChild(forgotPassword);

  // إرسال رابط استعادة كلمة المرور
  forgotPassword.addEventListener("click", async function () {
    try {
      forgotPassword.disabled = true;
      showMessage("جاري إرسال رابط استعادة كلمة المرور...", "#26364a");

      const result = await db.auth.resetPasswordForEmail(
        "Shatnawikhaled100@gmail.com",
        {
          redirectTo:
            "https://shatnawikhaled100.github.io/tameyeh-attendance/reset-password.html"
        }
      );

      if (result.error) {
        throw result.error;
      }

      showMessage(
        "تم إرسال رابط استعادة كلمة المرور. افحص بريدك الإلكتروني.",
        "green"
      );

    } catch (error) {
      console.error("Reset Password Error:", error);
      showMessage("تعذر إرسال الرابط: " + error.message, "red");
    } finally {
      forgotPassword.disabled = false;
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

      if (result.error) {
        throw result.error;
      }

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
      showMessage("تعذر تسجيل الدخول: " + error.message, "red");
      loginButton.disabled = false;
      loginButton.textContent = "تسجيل الدخول";
    }
  });
});
