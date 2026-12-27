
document.addEventListener("DOMContentLoaded", function () {
  const db = window.supabaseClient;

  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const numberInput = document.getElementById("employeeNumber");
  const passwordInput = document.getElementById("password");
  const loginButton = document.getElementById("loginButton");
  const message = document.getElementById("loginMessage");
  const forgotPassword = document.getElementById("forgotPassword");
  const loginBox = document.querySelector(".login");

  // الفروع المعتمدة في النظام
  const branches = [
    {
      id: "032d1a0b-66ac-4b83-aa2e-3a3c05a7bfe8",
      name: "مجمع عمان"
    },
    {
      id: "591fc9f9-d729-41fe-aae7-241853400db3",
      name: "دوار العيادات"
    },
    {
      id: "a368322e-42df-4c80-982f-fcd682a4bc5e",
      name: "إربد الأهلية"
    },
    {
      id: "c860ed54-a6ec-4128-abe8-23ecddb129f7",
      name: "دوار الدرة"
    },
    {
      id: "ecc6f13b-5564-46e6-8e5d-c61099ad1e08",
      name: "شارع الجامعة"
    }
  ];

  // التحقق من اتصال Supabase
  if (!db) {
    if (status) {
      status.textContent = "تعذر الاتصال بالنظام";
      status.style.color = "red";
    }
    console.error("supabaseClient غير موجود");
    return;
  }

  if (status) {
    status.textContent = "النظام متصل";
    status.style.color = "green";
  }

  // منع إدخال HTML غير آمن داخل الصفحات
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[char];
    });
  }

  // إظهار الرسائل
  function showMessage(text, type = "error") {
    if (!message) return;

    message.textContent = text;
    message.style.color = type === "success" ? "green" : "red";
  }

  // اسم الفرع حسب رقمه
  function getBranchName(branchId) {
    const branch = branches.find(item => item.id === branchId);
    return branch ? branch.name : "فرع غير معروف";
  }

  // تصميم مشترك للوحات التحكم
  function panelStyle() {
    return `
      direction:rtl;
      text-align:right;
      font-family:Arial,sans-serif;
      width:100%;
      max-width:750px;
      margin:20px auto;
      padding:20px;
      box-sizing:border-box;
    `;
  }

  function buttonStyle(color = "#198754") {
    return `
      background:${color};
      color:white;
      border:0;
      border-radius:8px;
      padding:11px 18px;
      cursor:pointer;
      font-size:15px;
      margin:5px 0;
    `;
  }

  function inputStyle() {
    return `
      display:block;
      width:100%;
      box-sizing:border-box;
      padding:12px;
      margin:8px 0 15px;
      border:1px solid #ccc;
      border-radius:7px;
      font-size:15px;
    `;
  }

  // تسجيل الخروج
  async function logout() {
    await db.auth.signOut();
    location.reload();
  }

  // =========================
  // لوحة المدير العام
  // =========================
  function showAdminPanel() {
    if (!loginBox) return;

    loginBox.innerHTML = `
      <div style="${panelStyle()}">
        <h2>لوحة المدير العام</h2>
        <p>نظام الحضور والانصراف - شركة طعمية للمطاعم</p>

        <hr>

        <h3>إنشاء حساب مدير فرع</h3>

        <form id="createManagerForm">

          <label>اسم مدير الفرع</label>
          <input
            id="managerName"
            type="text"
            required
            placeholder="الاسم الكامل"
            style="${inputStyle()}"
          >

          <label>الرقم الوظيفي</label>
          <input
            id="managerNumber"
            type="text"
            required
            placeholder="الرقم الوظيفي"
            style="${inputStyle()}"
          >

          <label>رقم الهاتف</label>
          <input
            id="managerPhone"
            type="tel"
            placeholder="رقم الهاتف"
            style="${inputStyle()}"
          >

          <label>كلمة المرور</label>
          <input
            id="managerPassword"
            type="password"
            required
            minlength="6"
            placeholder="كلمة المرور"
            style="${inputStyle()}"
          >

          <label>الفرع</label>
          <select
            id="managerBranch"
            required
            style="${inputStyle()}"
          >
            <option value="">اختر الفرع</option>
            ${branches.map(branch => `
              <option value="${branch.id}">
                ${escapeHTML(branch.name)}
              </option>
            `).join("")}
          </select>

          <button
            id="createManagerButton"
            type="submit"
            style="${buttonStyle()}"
          >
            إنشاء حساب مدير الفرع
          </button>

        </form>

        <p id="adminMessage" style="margin-top:15px;"></p>

        <hr>

        <button
          id="logoutButton"
          style="${buttonStyle("#dc3545")}"
        >
          تسجيل الخروج
        </button>
      </div>
    `;

    document.getElementById("logoutButton").onclick = logout;

    const createForm = document.getElementById("createManagerForm");
    const createButton = document.getElementById("createManagerButton");
    const adminMessage = document.getElementById("adminMessage");

    createForm.addEventListener("submit", async function (event) {
      event.preventDefault();

      const full_name = document.getElementById("managerName").value.trim();
      const employee_number = document.getElementById("managerNumber").value.trim();
      const phone = document.getElementById("managerPhone").value.trim();
      const password = document.getElementById("managerPassword").value;
      const branch_id = document.getElementById("managerBranch").value;

      if (!full_name || !employee_number || !password || !branch_id) {
        adminMessage.style.color = "red";
        adminMessage.textContent = "يرجى تعبئة جميع الحقول المطلوبة";
        return;
      }

      if (password.length < 6) {
        adminMessage.style.color = "red";
        adminMessage.textContent = "كلمة المرور يجب أن تكون 6 أحرف على الأقل";
        return;
      }

      createButton.disabled = true;
      createButton.textContent = "جارٍ إنشاء الحساب...";
      adminMessage.style.color = "#555";
      adminMessage.textContent = "يرجى الانتظار...";

      try {
        const { data, error } = await db.functions.invoke("dynamic-task", {
          body: {
            full_name,
            employee_number,
            password,
            branch_id,
            phone
          }
        });

        if (error) {
          let details = error.message || "حدث خطأ أثناء إنشاء الحساب";

          if (error.context && typeof error.context.json === "function") {
            try {
              const responseData = await error.context.json();
              details = responseData.error || responseData.message || details;
            } catch (_) {}
          }

          throw new Error(details);
        }

        if (data && data.error) {
          throw new Error(data.error);
        }

        adminMessage.style.color = "green";
        adminMessage.textContent =
          "تم إنشاء حساب مدير الفرع بنجاح. الرقم الوظيفي: " +
          employee_number;

        createForm.reset();

      } catch (error) {
        console.error("Create manager error:", error);

        adminMessage.style.color = "red";
        adminMessage.textContent =
          error.message || "تعذر إنشاء الحساب";
      } finally {
        createButton.disabled = false;
        createButton.textContent = "إنشاء حساب مدير الفرع";
      }
    });
  }

  // =========================
  // لوحة مدير الفرع
  // =========================
  async function showManagerPanel(profile) {
    if (!loginBox) return;

    const branchName = getBranchName(profile.branch_id);

    loginBox.innerHTML = `
      <div style="${panelStyle()}">
        <h2>لوحة إدارة الفرع</h2>

        <p>
          أهلاً ${escapeHTML(profile.full_name || "مدير الفرع")}
        </p>

        <h3>
          الفرع: ${escapeHTML(branchName)}
        </h3>

        <hr>

        <div id="managerStats">
          جارٍ تحميل بيانات الموظفين...
        </div>

        <div style="margin-top:20px;">
          <button
            id="refreshEmployees"
            style="${buttonStyle()}"
          >
            تحديث قائمة الموظفين
          </button>

          <button
            id="logoutButton"
            style="${buttonStyle("#dc3545")}"
          >
            تسجيل الخروج
          </button>
        </div>

        <hr>

        <h3>موظفو الفرع</h3>
        <div id="employeesList">
          جارٍ تحميل الموظفين...
        </div>
      </div>
    `;

    document.getElementById("logoutButton").onclick = logout;

    document.getElementById("refreshEmployees").onclick =
      loadBranchEmployees;

    async function loadBranchEmployees() {
      const stats = document.getElementById("managerStats");
      const list = document.getElementById("employeesList");

      stats.textContent = "جارٍ تحميل البيانات...";
      list.textContent = "جارٍ تحميل الموظفين...";

      try {
        const { data, error } = await db
          .from("employees")
          .select("id, full_name, employee_number, phone, role, is_active")
          .eq("branch_id", profile.branch_id)
          .order("employee_number", { ascending: true });

        if (error) throw error;

        const employees = data || [];

        const activeCount = employees.filter(
          employee => employee.is_active === true
        ).length;

        stats.innerHTML = `
          <div style="
            background:#f2f5f7;
            padding:15px;
            border-radius:8px;
            margin:10px 0;
          ">
            <p>
              إجمالي الموظفين:
              <strong>${employees.length}</strong>
            </p>

            <p>
              الموظفون النشطون:
              <strong>${activeCount}</strong>
            </p>

            <p>
              الموظفون غير النشطين:
              <strong>${employees.length - activeCount}</strong>
            </p>
          </div>
        `;

        if (employees.length === 0) {
          list.innerHTML = `
            <p style="color:#777;">
              لا يوجد موظفون مسجلون في هذا الفرع حالياً.
            </p>
          `;
          return;
        }

        list.innerHTML = employees.map(employee => `
          <div style="
            border:1px solid #ddd;
            border-radius:8px;
            padding:13px;
            margin:10px 0;
            background:white;
          ">
            <strong>
              ${escapeHTML(employee.full_name)}
            </strong>

            <p>
              الرقم الوظيفي:
              ${escapeHTML(employee.employee_number)}
            </p>

            <p>
              الهاتف:
              ${escapeHTML(employee.phone || "غير مسجل")}
            </p>

            <p>
              الصفة:
              ${employee.role === "manager" ? "مدير فرع" : "موظف"}
            </p>

            <p style="color:${
              employee.is_active ? "green" : "red"
            };">
              الحالة:
              ${employee.is_active ? "نشط" : "غير نشط"}
            </p>
          </div>
        `).join("");

      } catch (error) {
        console.error("Load employees error:", error);

        stats.textContent = "تعذر تحميل الإحصائيات";

        list.innerHTML = `
          <p style="color:red;">
            حدث خطأ أثناء تحميل الموظفين:
            ${escapeHTML(error.message || "خطأ غير معروف")}
          </p>
        `;
      }
    }

    await loadBranchEmployees();
  }

  // =========================
  // توجيه المستخدم حسب صلاحيته
  // =========================
  async function showUserPage(user) {
    if (!loginBox) return;

    loginBox.innerHTML = `
      <div style="${panelStyle()}">
        <p>جارٍ التحقق من صلاحيات الحساب...</p>
      </div>
    `;

    try {
      const { data: profile, error } = await db
        .from("profiles")
        .select("id, full_name, role, branch_id")
        .eq("id", user.id)
        .maybeSingle();

      if (error) throw error;

      if (!profile) {
        throw new Error("لم يتم العثور على ملف المستخدم");
      }

      if (profile.role === "admin") {
        showAdminPanel();
        return;
      }

      if (profile.role === "manager") {
        if (!profile.branch_id) {
          loginBox.innerHTML = `
            <div style="${panelStyle()}">
              <h3>خطأ في بيانات الحساب</h3>
              <p style="color:red;">
                حساب مدير الفرع غير مرتبط بفرع.
                يرجى مراجعة المدير العام.
              </p>
              <button
                id="logoutButton"
                style="${buttonStyle("#dc3545")}"
              >
                تسجيل الخروج
              </button>
            </div>
          `;

          document.getElementById("logoutButton").onclick = logout;
          return;
        }

        await showManagerPanel(profile);
        return;
      }

      // صفحة الموظف - سيتم تطويرها في المرحلة التالية
      loginBox.innerHTML = `
        <div style="${panelStyle()}">
          <h2>مرحباً ${escapeHTML(profile.full_name || "بك")}</h2>
          <p>تم تسجيل الدخول بنجاح.</p>
          <p>صفحة الموظف قيد التجهيز.</p>

          <button
            id="logoutButton"
            style="${buttonStyle("#dc3545")}"
          >
            تسجيل الخروج
          </button>
        </div>
      `;

      document.getElementById("logoutButton").onclick = logout;

    } catch (error) {
      console.error("Profile error:", error);

      loginBox.innerHTML = `
        <div style="${panelStyle()}">
          <h3 style="color:red;">تعذر فتح الحساب</h3>
          <p>${escapeHTML(error.message || "حدث خطأ")}</p>

          <button
            id="logoutButton"
            style="${buttonStyle("#dc3545")}"
          >
            تسجيل الخروج
          </button>
        </div>
      `;

      document.getElementById("logoutButton").onclick = logout;
    }
  }

  // =========================
  // تسجيل الدخول
  // =========================
  if (form) {
    form.addEventListener("submit", async function (event) {
      event.preventDefault();

      const employeeNumber = numberInput.value.trim();
      const password = passwordInput.value;

      if (!employeeNumber || !password) {
        showMessage("يرجى إدخال الرقم الوظيفي وكلمة المرور");
        return;
      }

      // حساب المدير العام
      // باقي الحسابات تستخدم البريد الوظيفي الداخلي
      const email = employeeNumber === "1994"
        ? "Shatnawikhaled100@gmail.com"
        : `emp${employeeNumber}@tameyeh.local`;

      loginButton.disabled = true;
      loginButton.textContent = "جارٍ تسجيل الدخول...";
      showMessage("");

      try {
        const { data, error } = await db.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        if (!data.user) {
          throw new Error("تعذر التحقق من الحساب");
        }

        await showUserPage(data.user);

      } catch (error) {
        console.error("Login error:", error);

        showMessage(
          error.message === "Invalid login credentials"
            ? "الرقم الوظيفي أو كلمة المرور غير صحيحة"
            : error.message || "حدث خطأ أثناء تسجيل الدخول"
        );

      } finally {
        loginButton.disabled = false;
        loginButton.textContent = "تسجيل الدخول";
      }
    });
  }

  // نسيت كلمة المرور
  if (forgotPassword) {
    forgotPassword.addEventListener("click", function (event) {
      event.preventDefault();
      showMessage("يرجى التواصل مع المدير العام لإعادة تعيين كلمة المرور");
    });
  }

  // =========================
  // استعادة الجلسة عند فتح الموقع
  // =========================
  async function restoreSession() {
    try {
      const { data, error } = await db.auth.getSession();

      if (error) throw error;

      if (data.session && data.session.user) {
        await showUserPage(data.session.user);
      }
    } catch (error) {
      console.error("Session restore error:", error);
    }
  }

  restoreSession();
});
