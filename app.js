
document.addEventListener("DOMContentLoaded", function () {
  const db = window.supabaseClient;

  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const numberInput = document.getElementById("employeeNumber");
  const passwordInput = document.getElementById("password");
  const loginButton = document.getElementById("loginButton");
  const message = document.getElementById("loginMessage");
  const forgotButton = document.getElementById("forgotPassword");
  const loginBox = document.querySelector(".login");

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

  if (!db) {
    status.textContent =
      "تعذر الاتصال بقاعدة البيانات. تحقق من ملف supabase.js";
    return;
  }

  status.textContent = "النظام متصل بقاعدة البيانات";

  function showMessage(text, color) {
    message.textContent = text;
    message.style.color = color || "#dc3545";
  }

  function showAdminPanel() {
    loginBox.innerHTML = `
      <h1>طعميه للمطاعم</h1>
      <h3>لوحة المدير العام</h3>

      <p>إنشاء حساب مدير فرع جديد</p>

      <form id="managerForm">
        <input id="managerName" type="text"
          placeholder="اسم مدير الفرع بالكامل" required>

        <input id="managerNumber" type="text"
          placeholder="الرقم الوظيفي" required>

        <input id="managerPhone" type="tel"
          placeholder="رقم الهاتف">

        <input id="managerPassword" type="password"
          placeholder="كلمة مرور المدير" required>

        <select id="managerBranch" required
          style="box-sizing:border-box;width:100%;padding:14px;margin:10px 0;border:1px solid #ddd;border-radius:8px;font-size:16px;">
          <option value="">اختر الفرع</option>
          ${branches.map(branch =>
            `<option value="${branch.id}">${branch.name}</option>`
          ).join("")}
        </select>

        <button type="submit" id="createManagerButton">
          إنشاء حساب المدير
        </button>
      </form>

      <p id="managerMessage"></p>

      <button type="button" id="logoutButton"
        style="margin-top:12px;background:#777;">
        تسجيل الخروج
      </button>
    `;

    document.getElementById("managerForm").addEventListener(
      "submit",
      async function (e) {
        e.preventDefault();

        const button = document.getElementById(
          "createManagerButton"
        );

        const result = document.getElementById(
          "managerMessage"
        );

        const full_name = document.getElementById(
          "managerName"
        ).value.trim();

        const employee_number = document.getElementById(
          "managerNumber"
        ).value.trim();

        const phone = document.getElementById(
          "managerPhone"
        ).value.trim();

        const password = document.getElementById(
          "managerPassword"
        ).value;

        const branch_id = document.getElementById(
          "managerBranch"
        ).value;

        if (
          !full_name ||
          !employee_number ||
          !password ||
          !branch_id
        ) {
          result.textContent =
            "يرجى تعبئة جميع الحقول المطلوبة";
          return;
        }

        if (password.length < 6) {
          result.textContent =
            "كلمة المرور يجب أن تكون 6 أحرف على الأقل";
          return;
        }

        button.disabled = true;
        button.textContent = "جاري إنشاء الحساب...";
        result.textContent = "";

        try {
          const { data, error } =
            await db.functions.invoke("dynamic-task", {
              body: {
                full_name,
                employee_number,
                password,
                branch_id,
                phone
              }
            });

          if (error) {
            throw error;
          }

          result.style.color = "#198754";
          result.textContent =
            "تم إنشاء حساب المدير بنجاح";

          document.getElementById(
            "managerForm"
          ).reset();

        } catch (error) {
          result.style.color = "#dc3545";

          let detail =
            error.message || "خطأ غير معروف";

          if (error.context) {
            try {
              const responseText =
                await error.context.clone().text();

              if (responseText) {
                detail = responseText;
              }
            } catch (e) {
              // الاحتفاظ برسالة الخطأ الأصلية
            }
          }

          result.textContent =
            "تفاصيل الخطأ: " + detail;
        }

        button.disabled = false;
        button.textContent = "إنشاء حساب المدير";
      }
    );

    document.getElementById("logoutButton").addEventListener(
      "click",
      async function () {
        await db.auth.signOut();
        location.reload();
      }
    );
  }

  async function showUserPage(user) {
    const { data: profile, error } = await db
      .from("profiles")
      .select("id, full_name, role, branch_id")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      showMessage(
        "تعذر قراءة الصلاحيات: " +
        error.message +
        " (Code: " + error.code + ")"
      );
      return;
    }

    if (!profile) {
      showMessage(
        "لا يوجد سجل صلاحيات في profiles لهذا الحساب. معرف الحساب: " +
        user.id
      );
      return;
    }

    if (profile.role === "admin") {
      showAdminPanel();
      return;
    }

    if (profile.role === "manager") {
      loginBox.innerHTML = `
        <h1>طعميه للمطاعم</h1>
        <h3>لوحة مدير الفرع</h3>
        <p>أهلاً ${profile.full_name || ""}</p>
        <p>تم تسجيل الدخول بنجاح.</p>
        <p>لوحة إدارة الفرع قيد التجهيز.</p>
        <button id="logoutButton">تسجيل الخروج</button>
      `;

      document.getElementById("logoutButton").addEventListener(
        "click",
        async function () {
          await db.auth.signOut();
          location.reload();
        }
      );

      return;
    }

    loginBox.innerHTML = `
      <h1>طعميه للمطاعم</h1>
      <h3>حساب الموظف</h3>
      <p>أهلاً ${profile.full_name || ""}</p>
      <p>تم تسجيل الدخول بنجاح.</p>
      <p>نظام الحضور والانصراف قيد التجهيز.</p>
      <button id="logoutButton">تسجيل الخروج</button>
    `;

    document.getElementById("logoutButton").addEventListener(
      "click",
      async function () {
        await db.auth.signOut();
        location.reload();
      }
    );
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();

    const employeeNumber = numberInput.value.trim();
    const password = passwordInput.value;

    if (!employeeNumber || !password) {
      showMessage("أدخل الرقم الوظيفي وكلمة المرور");
      return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "جاري تسجيل الدخول...";
    showMessage("");

    let email;

    if (employeeNumber === "1994") {
      email = "Shatnawikhaled100@gmail.com";
    } else {
      email = "emp" + employeeNumber + "@tameyeh.local";
    }

    try {
      const { data, error } =
        await db.auth.signInWithPassword({
          email: email,
          password: password
        });

      if (error) {
        showMessage(
          "تعذر تسجيل الدخول: " + error.message
        );

        loginButton.disabled = false;
        loginButton.textContent = "تسجيل الدخول";
        return;
      }

      await showUserPage(data.user);

    } catch (error) {
      showMessage(
        "حدث خطأ: " + error.message
      );
    }

    loginButton.disabled = false;
    loginButton.textContent = "تسجيل الدخول";
  });

  if (forgotButton) {
    forgotButton.addEventListener("click", function () {
      showMessage(
        "يرجى التواصل مع المدير العام لإعادة تعيين كلمة المرور.",
        "#198754"
      );
    });
  }

  db.auth.getSession().then(async function ({ data, error }) {
    if (error) {
      showMessage(
        "تعذر استعادة الجلسة: " + error.message
      );
      return;
    }

    if (data.session) {
      await showUserPage(data.session.user);
    }
  });
});
