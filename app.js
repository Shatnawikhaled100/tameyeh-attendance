document.addEventListener("DOMContentLoaded", function () {
  const db = window.supabaseClient;
async function logout() {
  await db.auth.signOut();
  window.location.reload();
}

window.logout = logout;
  const status = document.getElementById("connectionStatus");
  const form = document.getElementById("loginForm");
  const numberInput = document.getElementById("employeeNumber");
  const passwordInput = document.getElementById("password");
  const loginButton = document.getElementById("loginButton");
  const message = document.getElementById("loginMessage");
  const forgotPassword = document.getElementById("forgotPassword");
  const loginBox = document.querySelector(".login");

  // =====================================
  // إعدادات GPS
  // =====================================

  // يبقى false حتى ننتهي من مراجعة واختبار النظام.
  // لا تغيّره الآن.
  const GPS_CLIENT_ENABLED = true;

  const GPS_SEND_INTERVAL = 30000;
  let employeeWatchId = null;
  let lastGpsSentAt = 0;
  let gpsRequestInProgress = false;
  let attendanceTimerInterval = null;
  let attendanceRefreshInterval = null;
  let currentAttendanceStartedAt = null;

  const branches = [
    { id: "032d1a0b-66ac-4b83-aae2-3a3c05a7bfe8", name: "مجمع عمان" },
    { id: "591fc9f9-d729-41fe-aae7-241853400db3", name: "دوار العيادات" },
    { id: "a368322e-42df-4c80-982f-fcd682a4bc5e", name: "إربد الأهلية" },
    { id: "c860ed54-a6ec-4128-abe8-23ecddb129f7", name: "دوار الدرة" },
    { id: "ecc6f13b-5564-46e6-8e5d-c61099ad1e08", name: "شارع الجامعة" }
  ];

  if (!db) {
    if (status) status.textContent = "تعذر الاتصال بالنظام";
    console.error("Supabase client not found");
    return;
  }

  if (status) {
    status.textContent = "النظام متصل";
    status.style.color = "green";
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[c]);
  }

  function branchName(id) {
    return branches.find(b => b.id === id)?.name || "فرع غير معروف";
  }

  function localDate(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function formatDate(value) {
    if (!value) return "غير متوفر";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "غير متوفر";

    return date.toLocaleString("ar-JO", {
      dateStyle: "short",
      timeStyle: "short"
    });
  }

  function typeName(value) {
    const v = String(value || "").toLowerCase();

    if (["check_in", "checkin", "in", "دخول", "حضور"].includes(v)) return "حضور";
    if (["check_out", "checkout", "out", "خروج", "انصراف"].includes(v)) return "انصراف";

    return value || "غير محدد";
  }

  function pageStyle() {
    return `
      direction:rtl;
      text-align:right;
      font-family:Arial,sans-serif;
      width:100%;
      max-width:1000px;
      margin:15px auto;
      padding:15px;
      box-sizing:border-box;
      color:#222;
    `;
  }

  function btnStyle(color = "#1769aa") {
    return `
      background:${color};
      color:white;
      border:0;
      border-radius:7px;
      padding:10px 14px;
      margin:4px;
      cursor:pointer;
      font-size:14px;
    `;
  }

  function inputStyle() {
    return `
      width:100%;
      box-sizing:border-box;
      padding:11px;
      margin:7px 0 13px;
      border:1px solid #ccc;
      border-radius:7px;
      font-size:15px;
    `;
  }

  function cardStyle() {
    return `
      background:white;
      border:1px solid #ddd;
      border-radius:9px;
      padding:13px;
      margin:9px 0;
      overflow-wrap:anywhere;
    `;
  }

  function showMessage(text, color = "red") {
    if (!message) return;
    message.textContent = text;
    message.style.color = color;
  }

  function stopEmployeeGps() {
  if (employeeWatchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(employeeWatchId);
  }

  if (employeeGpsInterval !== null) {
    clearInterval(employeeGpsInterval);
    employeeGpsInterval = null;
  }

  employeeWatchId = null;
  lastGpsSentAt = 0;
  gpsRequestInProgress = false;
  if (attendanceTimerInterval !== null) clearInterval(attendanceTimerInterval);
  if (attendanceRefreshInterval !== null) clearInterval(attendanceRefreshInterval);
  attendanceTimerInterval = null;
  attendanceRefreshInterval = null;
  currentAttendanceStartedAt = null;
}


  // =====================================
// إرسال الموقع وتنفيذ بصمة الدوام
// =====================================

let employeeGpsInterval = null;

// الحصول على موقع الجهاز لحظة الضغط على زر البصمة
function getCurrentGpsPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("الجهاز لا يدعم تحديد الموقع"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      error => {
        if (error.code === 1) {
          reject(new Error("يرجى السماح للتطبيق باستخدام الموقع"));
        } else if (error.code === 2) {
          reject(new Error("موقع الجهاز غير متاح"));
        } else if (error.code === 3) {
          reject(new Error("انتهت مهلة تحديد الموقع"));
        } else {
          reject(new Error("تعذر تحديد الموقع"));
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 20000
      }
    );
  });
}

// إرسال أمر البصمة إلى النظام
async function invokeGpsAction(position, action) {
  const { data, error } = await db.functions.invoke(
    "gps-attendance",
    {
      body: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        action: action
      }
    }
  );

  if (error) {
    let detail = error.message || "تعذر تنفيذ العملية";

    if (error.context?.clone) {
      try {
        const response = await error.context.clone().json();
        detail = response.error || response.message || detail;
      } catch (_) {}
    }

    throw new Error(detail);
  }

  if (data?.error || data?.success === false) {
    throw new Error(data.error || data.message || "لم يتم تنفيذ البصمة");
  }
// قراءة الجلسة المفتوحة وعرض حالتها ومدة الدوام
async function refreshAttendancePanel(employeeId, prefix) {
  const state = document.getElementById(prefix + "AttendanceState");
  const startTime = document.getElementById(prefix + "AttendanceStartTime");
  const duration = document.getElementById(prefix + "AttendanceDuration");

  const checkInButton = document.getElementById(
    prefix === "employee" ? "checkInButton" : "managerCheckInButton"
  );

  const checkOutButton = document.getElementById(
    prefix === "employee" ? "checkOutButton" : "managerCheckOutButton"
  );

  if (!state || !startTime || !duration || !employeeId) return;

  try {
    const { data, error } = await db
      .from("attendance_sessions")
      .select("id, started_at, status")
      .eq("employee_id", employeeId)
      .eq("status", "open")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    if (data) {
      currentAttendanceStartedAt = data.started_at;

      state.textContent = "أنت على رأس الدوام";
      state.style.color = "green";

      startTime.textContent = formatDate(data.started_at);

      duration.textContent = formatAttendanceDuration(data.started_at);

      if (checkInButton) checkInButton.disabled = true;
      if (checkOutButton) checkOutButton.disabled = false;

    } else {
      currentAttendanceStartedAt = null;

      state.textContent = "لا يوجد دوام مفتوح حالياً";
      state.style.color = "#b7791f";

      startTime.textContent = "—";
      duration.textContent = "00:00:00";

      if (checkInButton) checkInButton.disabled = false;
      if (checkOutButton) checkOutButton.disabled = true;
    }

    if (attendanceTimerInterval !== null) {
      clearInterval(attendanceTimerInterval);
    }

    if (attendanceRefreshInterval !== null) {
      clearInterval(attendanceRefreshInterval);
    }

    attendanceTimerInterval = setInterval(() => {
      const timer = document.getElementById(
        prefix + "AttendanceDuration"
      );

      if (timer && currentAttendanceStartedAt) {
        timer.textContent = formatAttendanceDuration(
          currentAttendanceStartedAt
        );
      }
    }, 1000);

    attendanceRefreshInterval = setInterval(() => {
      refreshAttendancePanel(employeeId, prefix);
    }, GPS_SEND_INTERVAL);

  } catch (error) {
    console.error("Attendance session refresh error:", error);

    state.textContent =
      "تعذر تحميل حالة الدوام: " + (error.message || "");

    state.style.color = "red";
  }
}

// تنفيذ بصمة بدء أو إنهاء الدوام
async function performAttendanceAction(
  action,
  gpsStatus,
  button,
  employeeId,
  panelPrefix
) {
  if (button) {
    button.disabled = true;
    button.textContent = "جارٍ التحقق من الموقع...";
  }

  try {
    if (gpsStatus) {
      gpsStatus.textContent =
        "جارٍ تحديد موقعك والتحقق من الفرع...";

      gpsStatus.style.color = "#1769aa";
    }

    const position = await getCurrentGpsPosition();

    const data = await invokeGpsAction(position, action);

    if (employeeId && panelPrefix) {
      await refreshAttendancePanel(employeeId, panelPrefix);
    }

    if (gpsStatus) {
      gpsStatus.textContent =
        data.message ||
        (action === "check_in"
          ? "تم تسجيل بدء الدوام بنجاح"
          : "تم تسجيل إنهاء الدوام بنجاح");

      gpsStatus.style.color = "green";
    }

    if (button) {
      button.textContent =
        action === "check_in"
          ? "بصمة بدء الدوام"
          : "بصمة إنهاء الدوام";
    }

  } catch (error) {
    console.error("Attendance action error:", error);

    if (gpsStatus) {
      gpsStatus.textContent =
        error.message || "تعذر تنفيذ البصمة";

      gpsStatus.style.color = "red";
    }

  } finally {
    if (button) {
      button.disabled = false;

      button.textContent =
        action === "check_in"
          ? "بصمة بدء الدوام"
          : "بصمة إنهاء الدوام";
    }
  }
}

// تحديث الموقع فقط دون تسجيل حضور تلقائي
async function sendEmployeeLocation(position, gpsStatus) {
  if (!GPS_CLIENT_ENABLED || gpsRequestInProgress) return;

  const now = Date.now();

  if (now - lastGpsSentAt < GPS_SEND_INTERVAL) return;

  gpsRequestInProgress = true;
  lastGpsSentAt = now;

  try {
    const { data, error } = await db.functions.invoke(
      "gps-attendance",
      {
        body: {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          action: "location_update"
        }
      }
    );

    if (error) throw error;

    if (data?.error) throw new Error(data.error);

    if (gpsStatus) {
      if (data?.inside) {
        gpsStatus.textContent = "أنت داخل نطاق الفرع";
        gpsStatus.style.color = "green";

      } else if (data?.outside) {
        gpsStatus.textContent = "أنت خارج نطاق الفرع";
        gpsStatus.style.color = "#b7791f";

      } else {
        gpsStatus.textContent = "تم تحديث الموقع";
        gpsStatus.style.color = "#1769aa";
      }
    }

  } catch (error) {
    console.error("Employee GPS error:", error);

    if (gpsStatus) {
      gpsStatus.textContent =
        "تعذر تحديث الموقع: " +
        (error.message || "خطأ غير معروف");

      gpsStatus.style.color = "red";
    }

  } finally {
    gpsRequestInProgress = false;
  }
}

// بدء متابعة الموقع
function startEmployeeGps(gpsStatus) {
  stopEmployeeGps();

  if (!GPS_CLIENT_ENABLED) return;

  if (!navigator.geolocation) {
    gpsStatus.textContent = "الجهاز لا يدعم تحديد الموقع";
    gpsStatus.style.color = "red";
    return;
  }

  gpsStatus.textContent = "بانتظار إذن الموقع...";
  gpsStatus.style.color = "#1769aa";

  employeeWatchId = navigator.geolocation.watchPosition(
    position => {
      sendEmployeeLocation(position, gpsStatus);
    },

    error => {
      gpsStatus.textContent = "تعذر تحديد الموقع";
      gpsStatus.style.color = "red";
    },

    {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000
    }
  );

  employeeGpsInterval = setInterval(async () => {
    try {
      const position = await getCurrentGpsPosition();

      sendEmployeeLocation(position, gpsStatus);

    } catch (error) {
      console.error("GPS interval error:", error);
    }
  }, GPS_SEND_INTERVAL);
}

  return data;
}

// عرض مدة الدوام الحالية
function formatAttendanceDuration(startedAt) {
  if (!startedAt) return "00:00:00";
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const hours = String(Math.floor(seconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const remaining = String(seconds % 60).padStart(2, "0");
  return hours + ":" + minutes + ":" + remaining;
}
          <input id="managerName" required style="${inputStyle()}" placeholder="الاسم الكامل">

          <label>الرقم الوظيفي</label>
          <input id="managerNumber" required style="${inputStyle()}" placeholder="الرقم الوظيفي">

          <label>رقم الهاتف</label>
          <input id="managerPhone" style="${inputStyle()}" placeholder="رقم الهاتف">

          <label>كلمة المرور</label>
          <input id="managerPassword" type="password" minlength="6" required style="${inputStyle()}" placeholder="كلمة المرور">

          <label>الفرع</label>
          <select id="managerBranch" required style="${inputStyle()}">
            <option value="">اختر الفرع</option>
            ${branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}
          </select>

          <button id="createManagerButton" type="submit" style="${btnStyle("#1769aa")}">
            إنشاء حساب مدير الفرع
          </button>

        </form>

        <p id="adminMessage"></p>

        <hr>

        <h3>إدارة الموظفين</h3>
        <p>عرض موظفي جميع فروع الشركة</p>

        <label>البحث عن موظف</label>
        <input id="adminEmployeeSearch" type="search"
          style="${inputStyle()}"
          placeholder="ابحث بالاسم أو الرقم الوظيفي أو الهاتف">

        <label>تصفية حسب الفرع</label>
        <select id="adminEmployeeBranchFilter" style="${inputStyle()}">
          <option value="all">جميع الفروع</option>
          ${branches.map(b => `
            <option value="${b.id}">${esc(b.name)}</option>
          `).join("")}
        </select>

        <label>تصفية حسب حالة الحساب</label>
        <select id="adminEmployeeStatusFilter" style="${inputStyle()}">
          <option value="all">جميع الحالات</option>
          <option value="active">نشط</option>
          <option value="inactive">غير نشط</option>
        </select>

        <button id="refreshAdminEmployees" style="${btnStyle("#198754")}">
          تحديث قائمة الموظفين
        </button>

        <p id="adminEmployeeCount"></p>

        <div id="adminEmployeeList">
          جارٍ تحميل الموظفين...
        </div>

        <hr>

        <button id="logoutButton" style="${btnStyle("#dc3545")}">
          تسجيل الخروج
        </button>

      </div>
    `;

    document.getElementById("logoutButton").onclick = logout;

    let allAdminEmployees = [];

    const employeeList = document.getElementById("adminEmployeeList");
    const employeeSearch = document.getElementById("adminEmployeeSearch");
    const employeeCount = document.getElementById("adminEmployeeCount");

    const employeeBranchFilter =
      document.getElementById("adminEmployeeBranchFilter");

    const employeeStatusFilter =
      document.getElementById("adminEmployeeStatusFilter");

    function renderAdminEmployees() {
      const search = employeeSearch.value.trim().toLowerCase();
      const selectedBranch = employeeBranchFilter.value;
      const selectedStatus = employeeStatusFilter.value;

      const filtered = allAdminEmployees.filter(employee => {
        const name = String(employee.full_name || "").toLowerCase();
        const number = String(employee.employee_number || "").toLowerCase();
        const phone = String(employee.phone || "").toLowerCase();

        const matchesSearch =
          name.includes(search) ||
          number.includes(search) ||
          phone.includes(search);

        const matchesBranch =
          selectedBranch === "all" ||
          employee.branch_id === selectedBranch;

        const matchesStatus =
          selectedStatus === "all" ||
          (selectedStatus === "active" && employee.is_active === true) ||
          (selectedStatus === "inactive" && employee.is_active === false);

        return matchesSearch && matchesBranch && matchesStatus;
      });

      employeeCount.textContent =
        `إجمالي الموظفين: ${allAdminEmployees.length} | نتائج التصفية: ${filtered.length}`;

      if (!filtered.length) {
        employeeList.innerHTML = "<p>لا توجد نتائج مطابقة.</p>";
        return;
      }

      employeeList.innerHTML = filtered.map(employee => `
        <div style="${cardStyle()}">

          <h3>${esc(employee.full_name || "بدون اسم")}</h3>

          <p>
            الرقم الوظيفي:
            <strong>${esc(employee.employee_number || "غير متوفر")}</strong>
          </p>

          <p>الهاتف: ${esc(employee.phone || "غير مسجل")}</p>
          <p>الفرع: ${esc(branchName(employee.branch_id))}</p>

          <p>الصفة:
            ${employee.role === "manager" ? "مدير فرع" : "موظف"}
          </p>

          <p style="color:${employee.is_active ? "green" : "red"}">
            الحالة: ${employee.is_active ? "نشط" : "غير نشط"}
          </p>

          <button
            type="button"
            data-edit-employee="${esc(employee.id)}"
            style="${btnStyle("#0d6efd")}">
            تعديل البيانات
          </button>

          <button
            type="button"
            data-employee-action="${employee.is_active ? "deactivate" : "activate"}"
            data-employee-id="${esc(employee.id)}"
            style="${btnStyle(employee.is_active ? "#dc3545" : "#198754")}">
            ${employee.is_active ? "تعطيل الحساب" : "إعادة تفعيل الحساب"}
          </button>

        </div>
      `).join("");
    }

    async function loadAdminEmployees() {
      employeeList.innerHTML = "<p>جارٍ تحميل الموظفين...</p>";
      employeeCount.textContent = "";

      try {
        const { data, error } = await db
          .from("employees")
          .select("id, full_name, employee_number, phone, role, is_active, branch_id")
          .order("employee_number", { ascending: true });

        if (error) throw error;

        allAdminEmployees = data || [];
        renderAdminEmployees();

      } catch (error) {
        console.error("Admin employees error:", error);

        employeeList.innerHTML = `
          <p style="color:red">
            تعذر تحميل الموظفين: ${esc(error.message)}
          </p>
        `;
      }
    }

    employeeSearch.addEventListener("input", renderAdminEmployees);
    employeeBranchFilter.addEventListener("change", renderAdminEmployees);
    employeeStatusFilter.addEventListener("change", renderAdminEmployees);

    document.getElementById("refreshAdminEmployees").onclick =
      loadAdminEmployees;

    // تعطيل وتفعيل حساب الموظف

    employeeList.addEventListener("click", async event => {
      const button = event.target.closest("[data-employee-action]");
      if (!button) return;

      const action = button.dataset.employeeAction;
      const employeeId = button.dataset.employeeId;

      const employee = allAdminEmployees.find(
        e => String(e.id) === String(employeeId)
      );

      if (!employee) {
        alert("لم يتم العثور على الموظف");
        return;
      }

      const isActive = action === "activate";
      const operation = isActive ? "إعادة تفعيل" : "تعطيل";

      if (!confirm(`هل أنت متأكد من ${operation} حساب ${employee.full_name}؟`)) {
        return;
      }

      button.disabled = true;
      button.textContent = "جارٍ التنفيذ...";

      try {
        const { data, error } = await db.functions.invoke(
          "manage-employee",
          {
            body: {
              employee_id: employeeId,
              is_active: isActive
            }
          }
        );

        if (error) {
          let detail = error.message || "حدث خطأ";

          if (error.context?.clone) {
            try {
              const response = await error.context.clone().json();
              detail =
                response.error ||
                response.message ||
                response.details ||
                detail;
            } catch (_) {}
          }

          throw new Error(detail);
        }

        if (!data || !data.success) {
          throw new Error(data?.error || "فشلت عملية تغيير حالة الموظف");
        }
        alert(data.message);
        await loadAdminEmployees();

      } catch (error) {
        console.error("Manage employee error:", error);

        alert("تعذر تنفيذ العملية: " + (error.message || "خطأ غير معروف"));

        button.disabled = false;
        renderAdminEmployees();
      }
    });

    // تعديل بيانات الموظف

    employeeList.addEventListener("click", async event => {
      const button = event.target.closest("[data-edit-employee]");
      if (!button) return;

      const employeeId = button.dataset.editEmployee;

      const employee = allAdminEmployees.find(e => e.id === employeeId);

      if (!employee) {
        alert("لم يتم العثور على الموظف");
        return;
      }

      const oldModal = document.getElementById("editEmployeeModal");
      if (oldModal) oldModal.remove();

      const modal = document.createElement("div");
      modal.id = "editEmployeeModal";

      modal.style.cssText = `
        position:fixed;
        inset:0;
        background:rgba(0,0,0,.65);
        z-index:99999;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:12px;
        overflow:auto;
      `;

      modal.innerHTML = `
        <div style="
          background:white;
          width:100%;
          max-width:500px;
          max-height:90vh;
          overflow:auto;
          padding:20px;
          border-radius:12px;
          direction:rtl;
          text-align:right;
          box-sizing:border-box;
        ">

          <h3>تعديل بيانات الموظف</h3>

          <form id="editEmployeeForm">

            <label>الاسم الكامل</label>
            <input id="editFullName" required
              value="${esc(employee.full_name)}"
              style="${inputStyle()}">

            <label>الرقم الوظيفي</label>
            <input id="editEmployeeNumber" required inputmode="numeric"
              value="${esc(employee.employee_number)}"
              style="${inputStyle()}">

            <label>رقم الهاتف</label>
            <input id="editPhone"
              value="${esc(employee.phone || "")}"
              style="${inputStyle()}">

            <label>الفرع</label>
            <select id="editBranch" required style="${inputStyle()}">
              ${branches.map(b => `
                <option value="${b.id}"
                  ${b.id === employee.branch_id ? "selected" : ""}>
                  ${esc(b.name)}
                </option>
              `).join("")}
            </select>

            <p>
              الصفة الحالية:
              <strong>
                ${employee.role === "manager" ? "مدير فرع" : "موظف"}
              </strong>
            </p>

            <p style="color:#777;font-size:13px">
              لن يتم تغيير صلاحيات الحساب أو حالة التفعيل.
            </p>

            <p id="editEmployeeMessage"></p>

            <button id="saveEmployeeChanges" type="submit"
              style="${btnStyle("#198754")}">
              حفظ التعديلات
            </button>

            <button id="cancelEmployeeEdit" type="button"
              style="${btnStyle("#6c757d")}">
              إلغاء
            </button>

          </form>
        </div>
      `;

      loginBox.appendChild(modal);

      document.getElementById("cancelEmployeeEdit").onclick = () => {
        modal.remove();
      };

      document.getElementById("editEmployeeForm")
        .addEventListener("submit", async event => {
          event.preventDefault();

          const full_name =
            document.getElementById("editFullName").value.trim();

          const employee_number =
            document.getElementById("editEmployeeNumber").value.trim();

          const phone =
            document.getElementById("editPhone").value.trim();

          const branch_id =
            document.getElementById("editBranch").value;

          const editMessage =
            document.getElementById("editEmployeeMessage");

          const saveButton =
            document.getElementById("saveEmployeeChanges");

          if (!full_name || !employee_number || !branch_id) {
            editMessage.style.color = "red";
            editMessage.textContent = "يرجى تعبئة الحقول المطلوبة";
            return;
          }

          if (!/^\d+$/.test(employee_number)) {
            editMessage.style.color = "red";
            editMessage.textContent = "الرقم الوظيفي يجب أن يحتوي على أرقام فقط";
            return;
          }

          saveButton.disabled = true;
          saveButton.textContent = "جارٍ حفظ التعديلات...";
          editMessage.textContent = "";

          try {
            const { data, error } = await db.functions.invoke(
              "update-employee",
              {
                body: {
                  employee_id: employee.id,
                  full_name,
                  employee_number,
                  phone,
                  branch_id
                }
              }
            );

            if (error) {
              let detail = error.message || "حدث خطأ أثناء التعديل";

              if (error.context?.clone) {
                try {
                  const body = await error.context.clone().json();
                  detail = body.error || body.message || detail;
                } catch (_) {}
              }

              throw new Error(detail);
            }

            if (!data?.success) {
              throw new Error(data?.error || "تعذر حفظ التعديلات");
            }

            alert("تم تعديل بيانات الموظف بنجاح");
            modal.remove();
            await loadAdminEmployees();

          } catch (error) {
            console.error("Update employee error:", error);

            editMessage.style.color = "red";
            editMessage.textContent =
              error.message || "حدث خطأ أثناء حفظ التعديلات";

            saveButton.disabled = false;
            saveButton.textContent = "حفظ التعديلات";
          }
        });
    });

    // إنشاء موظف جديد

    const employeeForm = document.getElementById("createEmployeeForm");
    const employeeButton = document.getElementById("createEmployeeButton");
    const employeeMessage = document.getElementById("employeeMessage");

    employeeForm.addEventListener("submit", async event => {
      event.preventDefault();

      const full_name = document.getElementById("employeeName").value.trim();
      const employee_number = document.getElementById("newEmployeeNumber").value.trim();
      const phone = document.getElementById("employeePhone").value.trim();
      const password = document.getElementById("employeePassword").value;
      const branch_id = document.getElementById("employeeBranch").value;

      if (!full_name || !employee_number || !password || !branch_id) {
        employeeMessage.textContent = "يرجى تعبئة الحقول المطلوبة";
        employeeMessage.style.color = "red";
        return;
      }

      employeeButton.disabled = true;
      employeeButton.textContent = "جارٍ إنشاء الموظف...";
      employeeMessage.textContent = "";

      try {
        const { data, error } = await db.functions.invoke(
          "Creat-emplyee",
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
          let detail = error.message || "حدث خطأ";
          if (error.context?.clone) {
            try {
              const body = await error.context.clone().json();
              detail = body.error || body.message || detail;
            } catch (_) {}
          }

          throw new Error(detail);
        }

        if (data?.error) throw new Error(data.error);

        employeeMessage.style.color = "green";
        employeeMessage.textContent =
          `تم إنشاء الموظف بنجاح. الرقم الوظيفي: ${employee_number}`;

        employeeForm.reset();
        await loadAdminEmployees();

      } catch (error) {
        console.error("Create employee error:", error);
        employeeMessage.style.color = "red";
        employeeMessage.textContent = error.message || "تعذر إنشاء الموظف";

      } finally {
        employeeButton.disabled = false;
        employeeButton.textContent = "إضافة الموظف";
      }
    });

    // إنشاء مدير فرع

    const createForm = document.getElementById("createManagerForm");
    const createButton = document.getElementById("createManagerButton");
    const adminMessage = document.getElementById("adminMessage");

    createForm.addEventListener("submit", async event => {
      event.preventDefault();

      const full_name = document.getElementById("managerName").value.trim();
      const employee_number = document.getElementById("managerNumber").value.trim();
      const phone = document.getElementById("managerPhone").value.trim();
      const password = document.getElementById("managerPassword").value;
      const branch_id = document.getElementById("managerBranch").value;

      if (!full_name || !employee_number || !password || !branch_id) {
        adminMessage.textContent = "يرجى تعبئة الحقول المطلوبة";
        adminMessage.style.color = "red";
        return;
      }

      createButton.disabled = true;
      createButton.textContent = "جارٍ الإنشاء...";
      adminMessage.textContent = "";

      try {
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
          let detail = error.message || "حدث خطأ";

          if (error.context?.clone) {
            try {
              const body = await error.context.clone().json();
              detail = body.error || body.message || detail;
            } catch (_) {}
          }

          throw new Error(detail);
        }

        if (data?.error) throw new Error(data.error);

        adminMessage.style.color = "green";
        adminMessage.textContent =
          `تم إنشاء حساب مدير الفرع بنجاح. الرقم الوظيفي: ${employee_number}`;

        createForm.reset();
        await loadAdminEmployees();

      } catch (error) {
        console.error("Create manager error:", error);
        adminMessage.style.color = "red";
        adminMessage.textContent =
          error.message || "تعذر إنشاء حساب مدير الفرع";

      } finally {
        createButton.disabled = false;
        createButton.textContent = "إنشاء حساب مدير الفرع";
      }
    });

    loadAdminEmployees();
  }

  // =====================================
  // لوحة مدير الفرع
  // =====================================

  async function showManagerPanel(profile) {


    if (!loginBox) return;

    const branchId = profile.branch_id;
const { data: managerEmployee, error: managerEmployeeError } = await db
  .from("employees")
  .select("id, user_id, full_name, employee_number, branch_id, is_active")
  .eq("user_id", profile.id)
  .maybeSingle();

if (managerEmployeeError) throw managerEmployeeError;

if (!managerEmployee || managerEmployee.is_active !== true) {
  throw new Error("تعذر العثور على سجل وظيفي نشط لمدير الفرع");
}
    let employees = [];
    let attendanceRecords = [];
    let locations = [];
    let shiftTemplates = [];
    let currentSection = "home";

    loginBox.innerHTML = `
      <div style="${pageStyle()}">

        <h2>لوحة إدارة الفرع</h2>
        <h3>${esc(branchName(branchId))}</h3>
        <p>مدير الفرع: ${esc(profile.full_name)}</p>
<div style="${cardStyle()}">
  <h3>الحضور والانصراف الشخصي</h3>

  <button id="managerCheckInButton" style="${btnStyle("#198754")}">
    بصمة بدء الدوام
  </button>

  <button id="managerCheckOutButton" style="${btnStyle("#dc3545")}">
    بصمة إنهاء الدوام
  </button>

  <p>حالة الدوام: <strong id="managerAttendanceState">جارٍ التحميل...</strong></p>
  <p>وقت بدء الدوام: <span id="managerAttendanceStartTime">—</span></p>
  <p>مدة الدوام: <strong id="managerAttendanceDuration">00:00:00</strong></p>
  <p id="managerGpsStatus" style="color:#b7791f">
    جارٍ التحقق من الموقع...
  </p>
</div>

        <button id="logoutButton" style="${btnStyle("#dc3545")}">
          تسجيل الخروج
        </button>

        <hr>

        <div id="dashboardStats">جارٍ تحميل البيانات...</div>

        <div style="display:flex;flex-wrap:wrap;gap:5px;margin:15px 0">
          <button class="navBtn" data-section="home" style="${btnStyle()}">الرئيسية</button>
          <button class="navBtn" data-section="employees" style="${btnStyle()}">الموظفون</button>
          <button class="navBtn" data-section="attendance" style="${btnStyle()}">الحضور والانصراف</button>
          <button class="navBtn" data-section="locations" style="${btnStyle()}">مواقع الموظفين</button>
          <button class="navBtn" data-section="photos" style="${btnStyle()}">صور الإثبات</button>
          <button class="navBtn" data-section="reports" style="${btnStyle()}">التقارير</button>
          <button class="navBtn" data-section="shifts" style="${btnStyle()}">الشفتات والساعات</button>
        </div>

        <div id="managerContent">جارٍ التحميل...</div>
      </div>
    `;

    document.getElementById("logoutButton").onclick = logout;
const managerGpsStatus = document.getElementById("managerGpsStatus");
const managerCheckInButton = document.getElementById("managerCheckInButton");
const managerCheckOutButton = document.getElementById("managerCheckOutButton");

managerCheckInButton.onclick = () =>
  performAttendanceAction("check_in", managerGpsStatus, managerCheckInButton, managerEmployee.id, "manager");

managerCheckOutButton.onclick = () =>
  performAttendanceAction("check_out", managerGpsStatus, managerCheckOutButton, managerEmployee.id, "manager");

refreshAttendancePanel(managerEmployee.id, "manager");
startEmployeeGps(managerGpsStatus);
    document.querySelectorAll(".navBtn").forEach(button => {
      button.addEventListener("click", () => {
        currentSection = button.dataset.section;
        renderSection();
      });
    });

    async function loadData() {
      const stats = document.getElementById("dashboardStats");
      stats.textContent = "جارٍ تحميل بيانات الفرع...";

      try {
        const { data: employeeData, error: employeeError } = await db
          .from("employees")
          .select("id, full_name, employee_number, phone, role, is_active")
          .eq("branch_id", branchId)
          .order("employee_number", { ascending: true });

        if (employeeError) throw employeeError;
        employees = employeeData || [];

        const { data: shiftsData, error: shiftsError } = await db
          .from("branch_shift_templates")
          .select("day_of_week, shift_type, start_time, end_time, ends_next_day")
          .eq("branch_id", branchId)
          .order("day_of_week");

        if (shiftsError) throw shiftsError;
        shiftTemplates = shiftsData || [];

        const employeeIds = employees.map(e => e.id);

        attendanceRecords = [];
        locations = [];

        if (employeeIds.length > 0) {
          const [attendanceResult, locationResult] = await Promise.all([
            db.from("attendance_records")
              .select("id, employee_id, attendance_type, recorded_at, latitude, longitude, accuracy, selfie_url")
              .in("employee_id", employeeIds)
              .order("recorded_at", { ascending: false })
              .limit(1500),

            db.from("employee_location_status")
              .select("id, employee_id, branch_id, is_inside, entered_at, outside_since, last_seen_at, updated_at")
              .eq("branch_id", branchId)
              .in("employee_id", employeeIds)
              .order("updated_at", { ascending: false })
          ]);

          if (attendanceResult.error) throw attendanceResult.error;
          if (locationResult.error) throw locationResult.error;

          attendanceRecords = attendanceResult.data || [];
          locations = locationResult.data || [];
        const today = localDate();

        const todayRecords = attendanceRecords.filter(record =>
          record.recorded_at &&
          localDate(new Date(record.recorded_at)) === today
        );

        const activeCount = employees.filter(e => e.is_active).length;
        const insideCount = locations.filter(l => l.is_inside).length;

        stats.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
            <div style="${cardStyle()}"><h2>${employees.length}</h2><p>إجمالي الموظفين</p></div>
            <div style="${cardStyle()}"><h2>${activeCount}</h2><p>الموظفون النشطون</p></div>
            <div style="${cardStyle()}"><h2>${todayRecords.length}</h2><p>حركات الحضور اليوم</p></div>
            <div style="${cardStyle()}"><h2>${insideCount}</h2><p>داخل نطاق الفرع حسب آخر تحديث</p></div>
          </div>

          <button id="refreshData" style="${btnStyle("#198754")}">
            تحديث البيانات
          </button>
        `;

        document.getElementById("refreshData").onclick = async () => {
          await loadData();
          renderSection();
        };

        renderSection();

      } catch (error) {
        console.error("Manager data error:", error);

        stats.innerHTML = `
          <p style="color:red">تعذر تحميل البيانات: ${esc(error.message)}</p>
          <button id="retryData" style="${btnStyle()}">إعادة المحاولة</button>
        `;

        document.getElementById("retryData").onclick = loadData;
      }
    }

    function employeeName(id) {
      const employee = employees.find(e => e.id === id);
      return employee ? employee.full_name : "موظف غير معروف";
    }

    function employeeNumber(id) {
      const employee = employees.find(e => e.id === id);
      return employee ? employee.employee_number : "";
    }

    function renderEmployees() {
      if (!employees.length) return "<p>لا يوجد موظفون في هذا الفرع.</p>";

      return employees.map(e => `
        <div style="${cardStyle()}">
          <h3>${esc(e.full_name)}</h3>
          <p>الرقم الوظيفي: ${esc(e.employee_number)}</p>
          <p>الهاتف: ${esc(e.phone || "غير مسجل")}</p>
          <p>الصفة: ${e.role === "manager" ? "مدير فرع" : "موظف"}</p>
          <p style="color:${e.is_active ? "green" : "red"}">
            الحالة: ${e.is_active ? "نشط" : "غير نشط"}
          </p>
        </div>
      `).join("");
    }

    function renderAttendance() {
      if (!attendanceRecords.length) return "<p>لا توجد سجلات حضور مسجلة.</p>";

      return `
        <p>آخر ${attendanceRecords.length} حركة مسجلة:</p>
        ${attendanceRecords.map(r => `
          <div style="${cardStyle()}">
            <strong>${esc(employeeName(r.employee_id))}</strong>
            <p>الرقم الوظيفي: ${esc(employeeNumber(r.employee_id))}</p>
            <p>الحركة: ${esc(typeName(r.attendance_type))}</p>
            <p>الوقت: ${esc(formatDate(r.recorded_at))}</p>
            <p>دقة GPS: ${r.accuracy == null ? "غير متوفرة" : esc(r.accuracy) + " متر"}</p>
            ${
              r.latitude != null && r.longitude != null
                ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${encodeURIComponent(r.latitude + "," + r.longitude)}">فتح موقع الحركة على الخريطة</a>`
                : "<p>لا توجد إحداثيات للموقع</p>"
            }
          </div>
        `).join("")}
      `;
    }

    function renderLocations() {
      if (!locations.length) return "<p>لا توجد بيانات مواقع متاحة حالياً.</p>";

      return locations.map(location => {
        const employee = employees.find(e => e.id === location.employee_id);

        return `
          <div style="${cardStyle()}">
            <strong>${esc(employee?.full_name || "موظف غير معروف")}</strong>
            <p>الرقم الوظيفي: ${esc(employee?.employee_number || "")}</p>
            <p style="color:${location.is_inside ? "green" : "red"}">
              الحالة: ${location.is_inside ? "داخل النطاق" : "خارج النطاق"}
            </p>
            <p>آخر تحديث: ${esc(formatDate(location.last_seen_at || location.updated_at))}</p>
            <p>وقت الدخول: ${esc(formatDate(location.entered_at))}</p>
            <p>وقت الخروج من النطاق: ${esc(formatDate(location.outside_since))}</p>
            <p>ملاحظة: الموقع يعكس آخر تحديث مسجل وليس تتبعاً حياً مستمراً.</p>
          </div>
        `;
      }).join("");
    }

    function renderPhotos() {
      const recordsWithPhotos = attendanceRecords.filter(r => r.selfie_url);

      if (!recordsWithPhotos.length) {
        return "<p>لا توجد صور إثبات حضور ضمن السجلات المحملة.</p>";
      }

      return recordsWithPhotos.map(r => `
        <div style="${cardStyle()}">
          <strong>${esc(employeeName(r.employee_id))}</strong>
          <p>${esc(typeName(r.attendance_type))}</p>
          <p>${esc(formatDate(r.recorded_at))}</p>
          <a href="${esc(r.selfie_url)}" target="_blank" rel="noopener">
            <img src="${esc(r.selfie_url)}" alt="صورة إثبات الحضور"
              loading="lazy"
              style="display:block;max-width:100%;max-height:300px;border-radius:8px;margin:10px 0">
            فتح الصورة
          </a>
        </div>
      `).join("");
    }

    function renderReports() {
      const today = localDate();
      const month = today.slice(0, 7);

      const daily = attendanceRecords.filter(r =>
        r.recorded_at && localDate(new Date(r.recorded_at)) === today
      );

      const monthly = attendanceRecords.filter(r =>
        r.recorded_at && localDate(new Date(r.recorded_at)).slice(0, 7) === month
      );

      return `
        <div style="${cardStyle()}">
          <h3>التقرير اليومي</h3>
          <p>التاريخ: ${today}</p>
          <p>عدد حركات الحضور والانصراف: <strong>${daily.length}</strong></p>
          <p>عدد الموظفين الذين لديهم حركة اليوم:
            <strong>${new Set(daily.map(r => r.employee_id)).size}</strong>
          </p>
        </div>

        <div style="${cardStyle()}">
          <h3>التقرير الشهري</h3>
          <p>الشهر: ${month}</p>
          <p>عدد حركات الحضور والانصراف: <strong>${monthly.length}</strong></p>
          <p>عدد الموظفين الذين لديهم حركة هذا الشهر:
            <strong>${new Set(monthly.map(r => r.employee_id)).size}</strong>
          </p>
        </div>

        <p style="color:#777">
          هذه إحصائيات الحركات المسجلة ضمن آخر 1500 سجل محمّل.
          لا تمثل ساعات العمل أو التأخير الفعلي.
        </p>
      `;
    }

    function renderShifts() {
      const days = [
        "الأحد", "الإثنين", "الثلاثاء", "الأربعاء",
        "الخميس", "الجمعة", "السبت"
      ];

      if (!shiftTemplates.length) {
        return `
          <div style="${cardStyle()}">
            <h3>الشفتات وساعات العمل</h3>
            <p>لا توجد مواعيد ورديات مسجلة لهذا الفرع.</p>
          </div>
        `;
      }

      return `
        <div style="${cardStyle()}">
          <h3>جدول الورديات المعتمد</h3>
          <p>الفرع: ${esc(branchName(branchId))}</p>

          ${days.map((day, index) => {
            const shifts = shiftTemplates.filter(
              s => Number(s.day_of_week) === index
            );

            if (!shifts.length) return "";

            return `
              <div style="border-top:1px solid #ddd;padding:10px 0">
                <h4>${day}</h4>
                ${shifts.map(s => `
                  <div style="padding:7px 0">
                    <strong>
                      ${s.shift_type === "morning" ? "الوردية الصباحية" : "الوردية المسائية"}
                    </strong>
                    <p>
                      من ${esc(String(s.start_time).slice(0, 5))}
                      إلى ${esc(String(s.end_time).slice(0, 5))}
                      ${s.ends_next_day ? " (اليوم التالي)" : ""}
                    </p>
                  </div>
                `).join("")}
              </div>
            `;
          }).join("")}
        </div>

        <p style="color:#777">
          هذه مواعيد الدوام المعتمدة للفرع، وليست سجلات حضور فعلية.
          مدير الفرع يستطيع مشاهدة المواعيد فقط.
        </p>
      `;
    }

    function renderSection() {
      const content = document.getElementById("managerContent");
      if (!content) return;

      switch (currentSection) {
        case "home":
          content.innerHTML = `
            <h3>الرئيسية</h3>
            <p>مرحباً بك في لوحة متابعة ${esc(branchName(branchId))}.</p>
            <p>يمكنك اختيار القسم المطلوب من القائمة أعلاه.</p>
          `;
          break;

        case "employees":
          content.innerHTML = `<h3>موظفو الفرع</h3>${renderEmployees()}`;
          break;

        case "attendance":
          content.innerHTML = `<h3>الحضور والانصراف</h3>${renderAttendance()}`;
          break;

        case "locations":
          content.innerHTML = `<h3>مواقع الموظفين</h3>${renderLocations()}`;
          break;

        case "photos":
          content.innerHTML = `<h3>صور الإثبات</h3>${renderPhotos()}`;
          break;

        case "reports":
          content.innerHTML = `<h3>التقارير</h3>${renderReports()}`;
          break;

        case "shifts":
          content.innerHTML = `<h3>الشفتات والساعات</h3>${renderShifts()}`;
          break;
      }
        case "photos":
          content.innerHTML = `<h3>صور إثبات الحضور</h3>${renderPhotos()}`;
          break;

        case "reports":
          content.innerHTML = `<h3>التقارير اليومية والشهرية</h3>${renderReports()}`;
          break;

        case "shifts":
          content.innerHTML = renderShifts();
          break;
      }
    }

    await loadData();
  }

  // =====================================
  // صفحة الموظف
  // =====================================

  async function showEmployeePage(user, profile) {
    stopEmployeeGps();

    if (!loginBox) return;

    loginBox.innerHTML = `
      <div style="${pageStyle()}">
        <h2>صفحة الموظف</h2>
        <p>جارٍ تحميل بيانات الموظف...</p>
      </div>
    `;

    try {
      // البحث أولاً عن user_id ثم عن id.
      // هذا يدعم السجلات المرتبطة بأي من الطريقتين.
      const { data: employee, error } = await db
        .from("employees")
        .select("id, user_id, full_name, employee_number, phone, branch_id, is_active")
        .or(`user_id.eq.${user.id},id.eq.${user.id}`)
        .maybeSingle();

      if (error) throw error;

      if (!employee) {
        throw new Error(
          "لم يتم العثور على سجل موظف مرتبط بمعرّف هذا الحساب. يلزم مراجعة ربط الحساب بسجل الموظف."
        );
      }

      if (employee.is_active !== true) {
        throw new Error("هذا الحساب غير نشط. يرجى مراجعة المدير العام");
      }

      loginBox.innerHTML = `
        <div style="${pageStyle()}">

          <h2>مرحباً ${esc(employee.full_name || profile.full_name || "بك")}</h2>

          <div style="${cardStyle()}">
            <h3>بيانات الموظف</h3>
            <p>الاسم: <strong>${esc(employee.full_name || "غير متوفر")}</strong></p>
            <p>الرقم الوظيفي: <strong>${esc(employee.employee_number || "غير متوفر")}</strong></p>
            <p>الفرع: <strong>${esc(branchName(employee.branch_id))}</strong></p>
            <p>حالة الحساب: <span style="color:green">نشط</span></p>
          </div>

         <div style="${cardStyle()}">
  <h3>الحضور والانصراف</h3>

  <button id="checkInButton" style="${btnStyle("#198754")}">
    بصمة بدء الدوام
  </button>

  <button id="checkOutButton" style="${btnStyle("#dc3545")}">
    بصمة إنهاء الدوام
  </button>

  <p>حالة الدوام: <strong id="employeeAttendanceState">جارٍ التحميل...</strong></p>
  <p>وقت بدء الدوام: <span id="employeeAttendanceStartTime">—</span></p>
  <p>مدة الدوام: <strong id="employeeAttendanceDuration">00:00:00</strong></p>
  <p id="employeeGpsStatus" style="color:#b7791f">
    جارٍ التحقق من الموقع...
  </p>
</div>

          <div style="${cardStyle()}">
            <h3>تعليمات مهمة</h3>
            <ul>
              <li>اسمح للمتصفح باستخدام موقع الهاتف عند تفعيل المتابعة.</li>
              <li>فعّل خدمة الموقع GPS في الهاتف.</li>
              <li>اترك صفحة النظام مفتوحة أثناء الدوام.</li>
              <li>إغلاق الصفحة أو توقف المتصفح قد يوقف إرسال تحديثات الموقع.</li>
            </ul>
          </div>

          <button id="logoutButton" style="${btnStyle("#dc3545")}">
            تسجيل الخروج
          </button>

        </div>
      `;

      document.getElementById("logoutButton").onclick = logout;

      const gpsStatus = document.getElementById("employeeGpsStatus");

const checkInButton = document.getElementById("checkInButton");
const checkOutButton = document.getElementById("checkOutButton");

checkInButton.onclick = () =>
  performAttendanceAction("check_in", gpsStatus, checkInButton, employee.id, "employee");

checkOutButton.onclick = () =>
  performAttendanceAction("check_out", gpsStatus, checkOutButton, employee.id, "employee");
      startEmployeeGps(gpsStatus);

    } catch (error) {
      console.error("Employee page error:", error);

      loginBox.innerHTML = `
        <div style="${pageStyle()}">
          <h2>تعذر فتح صفحة الموظف</h2>
          <p style="color:red">${esc(error.message)}</p>
          <button id="logoutButton" style="${btnStyle("#dc3545")}">
            تسجيل الخروج
          </button>
        </div>
      `;

      document.getElementById("logoutButton").onclick = logout;
    }
  }

  // =====================================
  // التحقق من المستخدم وصلاحياته
  // =====================================

  async function showUserPage(user) {
    if (!loginBox) return;

    stopEmployeeGps();

    loginBox.innerHTML = `
      <div style="${pageStyle()}">
        جارٍ التحقق من الحساب...
      </div>
    `;

    try {
      const { data: profile, error } = await db
        .from("profiles")
        .select("id, full_name, role, branch_id")
        .eq("id", user.id)
        .maybeSingle();

      if (error) throw error;
      if (!profile) throw new Error("لم يتم العثور على بيانات المستخدم");

      if (profile.role === "admin") {
        showAdminPanel();
        return;
      }

      if (profile.role === "manager") {
        if (!profile.branch_id) {
          throw new Error("حساب مدير الفرع غير مرتبط بفرع");
        }

        await showManagerPanel(profile);
        return;
      }

      await showEmployeePage(user, profile);

    } catch (error) {
      console.error("Profile error:", error);

      loginBox.innerHTML = `
        <div style="${pageStyle()}">
          <h3 style="color:red">تعذر فتح الحساب</h3>
          <p>${esc(error.message)}</p>
          <button id="logoutButton" style="${btnStyle("#dc3545")}">
            تسجيل الخروج
          </button>
        </div>
      `;

      document.getElementById("logoutButton").onclick = logout;
    }
  }

  // =====================================
  // تسجيل الدخول
  // =====================================

  if (form) {
    form.addEventListener("submit", async event => {
      event.preventDefault();

      const employeeNumber = numberInput.value.trim();
      const password = passwordInput.value;

      if (!employeeNumber || !password) {
        showMessage("يرجى إدخال الرقم الوظيفي وكلمة المرور");
        return;
      }

      const email = employeeNumber === "1994"
        ? "shatnawikhaled100@gmail.com"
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
        if (!data.user) throw new Error("تعذر التحقق من الحساب");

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

  if (forgotPassword) {
    forgotPassword.addEventListener("click", event => {
      event.preventDefault();
      showMessage("يرجى التواصل مع المدير العام لإعادة تعيين كلمة المرور");
    });
  }

  // =====================================
  // استعادة الجلسة السابقة
  // =====================================

  async function restoreSession() {
    try {
      const { data, error } = await db.auth.getSession();
      if (error) throw error;

      if (data.session?.user) {
        await showUserPage(data.session.user);
      }

    } catch (error) {
      console.error("Session restore error:", error);
    }
  }

  restoreSession();
});