
document.addEventListener("DOMContentLoaded", async function () {
  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const employeeNumber = document.getElementById("employeeNumber");
  const password = document.getElementById("password");
  const loginBox = document.querySelector(".login");
  const loginButton = document.getElementById("loginButton");
  const forgotButton = document.getElementById("forgotPassword");

  const db = window.supabaseClient;

  function showMessage(message, color = "red") {
    if (status) {
      status.textContent = message;
      status.style.color = color;
    }
  }

  if (!db) {
    showMessage("فشل تحميل الاتصال بقاعدة البيانات");
    return;
  }

  showMessage("تم تجهيز الاتصال بقاعدة البيانات", "green");

  // استعادة كلمة المرور
  if (forgotButton) {
    forgotButton.addEventListener("click", async function () {
      try {
        forgotButton.disabled = true;
        showMessage("جاري إرسال رابط الاستعادة...", "#26364a");

        const { error } = await db.auth.resetPasswordForEmail(
          "Shatnawikhaled100@gmail.com",
          {
            redirectTo:
              "https://shatnawikhaled100.github.io/tameyeh-attendance/reset-password.html"
          }
        );

        if (error) throw error;

        showMessage("تم إرسال رابط الاستعادة إلى بريد المدير العام", "green");
      } catch (error) {
        showMessage("تعذر إرسال الرابط: " + error.message);
      } finally {
        forgotButton.disabled = false;
      }
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[char];
    });
  }

  // عرض لوحة التحكم حسب الصلاحية
  async function showDashboard(user) {
    showMessage("جاري قراءة صلاحيات الحساب...", "#26364a");

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("full_name, role, branch_id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Profile Error:", profileError);
      throw new Error(
        "تعذر قراءة الصلاحيات: " +
        profileError.message +
        " (Code: " + (profileError.code || "غير معروف") + ")"
      );
    }

    if (!profile) {
      throw new Error(
        "لا يوجد سجل صلاحيات في profiles لهذا الحساب. معرف الحساب: " +
        user.id
      );
    }

    const { data: employee, error: employeeError } = await db
      .from("employees")
      .select("id, employee_number, full_name, branch_name, is_active, role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (employeeError) {
      console.error("Employee Error:", employeeError);
      throw new Error(
        "تعذر قراءة بيانات الموظف: " + employeeError.message
      );
    }

    if (!employee) {
      throw new Error("لا يوجد سجل موظف مرتبط بحساب الدخول");
    }

    if (!employee.is_active) {
      throw new Error("حساب الموظف غير مفعل");
    }

    loginBox.innerHTML = `
      <h1>أهلاً ${escapeHtml(profile.full_name || employee.full_name || "بك")}</h1>
      <h3>نظام الحضور والانصراف</h3>
      <p>الرقم الوظيفي: ${escapeHtml(employee.employee_number || "")}</p>
      <p>الفرع: ${escapeHtml(employee.branch_name || "غير محدد")}</p>
      <p>الصلاحية: ${escapeHtml(profile.role)}</p>
      <p style="color:green">تم تسجيل الدخول بنجاح</p>
      <div id="dashboardContent"></div>
      <button type="button" id="logoutButton"
        style="margin-top:15px;background:#a83232">
        تسجيل الخروج
      </button>
    `;

    document.getElementById("logoutButton").addEventListener("click", async () => {
      await db.auth.signOut();
      location.reload();
    });

    if (profile.role === "admin") {
      await showAdminPanel();
    } else if (profile.role === "manager") {
      document.getElementById("dashboardContent").innerHTML =
        "<p>لوحة مدير الفرع قيد التجهيز.</p>";
    } else {
      document.getElementById("dashboardContent").innerHTML =
        "<p>تم تسجيل دخول الموظف بنجاح.</p>";
    }
  }

  // لوحة المدير العام لإضافة مدير فرع
  async function showAdminPanel() {
    const dashboard = document.getElementById("dashboardContent");

    dashboard.innerHTML = `
      <hr>
      <h3>إضافة مدير فرع</h3>
      <form id="createManagerForm">
        <input id="managerName" type="text"
          placeholder="اسم مدير الفرع بالكامل" required>

        <input id="managerNumber" type="text"
          placeholder="الرقم الوظيفي" required>

        <input id="managerPhone" type="tel"
          placeholder="رقم الهاتف">

        <input id="managerPassword" type="password"
          placeholder="كلمة المرور (8 أحرف على الأقل)"
          minlength="8" required>

        <select id="managerBranch" required
          style="width:100%;padding:14px;margin:10px 0;border-radius:8px">
          <option value="">جاري تحميل الفروع...</option>
        </select>

        <button type="submit" id="createManagerButton">
          إنشاء مدير الفرع
        </button>

        <p id="managerMessage"></p>
      </form>
    `;

    const branchSelect = document.getElementById("managerBranch");
    const message = document.getElementById("managerMessage");
    const createForm = document.getElementById("createManagerForm");
    const createButton = document.getElementById("createManagerButton");

    const { data: branches, error } = await db
      .from("branches")
      .select("id, name")
      .order("name");

    if (error || !branches || branches.length === 0) {
      branchSelect.innerHTML =
        '<option value="">تعذر تحميل الفروع</option>';
      message.textContent = error
        ? "خطأ في تحميل الفروع: " + error.message
        : "لا توجد فروع مسجلة";
      message.style.color = "red";
      return;
    }

    branchSelect.innerHTML =
      '<option value="">اختر الفرع</option>' +
      branches.map(branch =>
        `<option value="${escapeHtml(branch.id)}">${escapeHtml(branch.name)}</option>`
      ).join("");

    createForm.addEventListener("submit", async function (event) {
      event.preventDefault();

      const full_name =
        document.getElementById("managerName").value.trim();

      const employee_number =
        document.getElementById("managerNumber").value.trim();

      const phone =
        document.getElementById("managerPhone").value.trim();

      const password =
        document.getElementById("managerPassword").value;

      const branch_id = branchSelect.value;

      if (!full_name || !employee_number || !password || !branch_id) {
        message.textContent = "يرجى تعبئة جميع الحقول المطلوبة";
        message.style.color = "red";
        return;
      }

      try {
        createButton.disabled = true;
        createButton.textContent = "جاري إنشاء الحساب...";
        message.textContent = "يرجى الانتظار...";
        message.style.color = "#26364a";

        const { data, error } = await db.functions.invoke(
          "create-manager",
          {
            body: {
              full_name,
              employee_number,
              password,
              branch_id,
              phone
            }
          }
        );

        if (error) {
          let details = error.message;

          try {
            if (error.context) {
              const response = await error.context.json();
              if (response.error) details = response.error;
            }
          } catch (_) {}

          throw new Error(details);
        }

        if (!data || !data.success) {
          throw new Error(data?.error || "تعذر إنشاء مدير الفرع");
        }

        message.textContent = "تم إنشاء مدير الفرع بنجاح";
        message.style.color = "green";
        createForm.reset();

      } catch (error) {
        console.error("Create Manager Error:", error);
        message.textContent = "خطأ: " + error.message;
        message.style.color = "red";
      } finally {
        createButton.disabled = false;
        createButton.textContent = "إنشاء مدير الفرع";
      }
    });
  }

  // تسجيل الدخول
  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    const number = employeeNumber.value.trim();
    const pass = password.value;

    if (!number || !pass) {
      showMessage("أدخل الرقم الوظيفي وكلمة المرور");
      return;
    }

    try {
      loginButton.disabled = true;
      loginButton.textContent = "جاري تسجيل الدخول...";
      showMessage("جاري التحقق من البيانات...", "#26364a");

      const email = number === "1994"
        ? "Shatnawikhaled100@gmail.com"
        : `emp${number}@tameyeh.local`;

      const { data, error } = await db.auth.signInWithPassword({
        email,
        password: pass
      });

      if (error) throw error;

      await showDashboard(data.user);

    } catch (error) {
      console.error("Login Error:", error);
      await db.auth.signOut();
      showMessage("تعذر تسجيل الدخول: " + error.message);
      loginButton.disabled = false;
      loginButton.textContent = "تسجيل الدخول";
    }
  });

  // استعادة الجلسة
  const { data: sessionData, error: sessionError } =
    await db.auth.getSession();

  if (sessionError) {
    showMessage("تعذر استعادة الجلسة: " + sessionError.message);
    return;
  }

  if (sessionData.session) {
    try {
      await showDashboard(sessionData.session.user);
    } catch (error) {
      console.error("Session Error:", error);
      showMessage(error.message);
    }
  }
});
