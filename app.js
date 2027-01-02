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

  const GPS_CLIENT_ENABLED = true;
  const GPS_SEND_INTERVAL = 30000;

  let employeeWatchId = null;
  let employeeGpsInterval = null;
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

  // =====================================
  // أدوات مساعدة
  // =====================================

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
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

    if (Number.isNaN(date.getTime())) {
      return "غير متوفر";
    }

    return date.toLocaleString("ar-JO", {
      dateStyle: "short",
      timeStyle: "short"
    });
  }

  function typeName(value) {
    const v = String(value || "").toLowerCase();

    if (["check_in", "checkin", "in", "دخول", "حضور"].includes(v)) {
      return "حضور";
    }

    if (["check_out", "checkout", "out", "خروج", "انصراف"].includes(v)) {
      return "انصراف";
    }

    return value || "غير محدد";
  }

  // =====================================
  // نافذة تفاصيل الموظف والإجازات
  // =====================================

  async function openEmployeeDetails(employee, permissions = {}) {
    const canCreate = permissions.canCreate === true;
    const canEdit = permissions.canEdit === true;

    document.getElementById("employeeDetailsModal")?.remove();

    const modal = document.createElement("div");
    modal.id = "employeeDetailsModal";
    modal.style.cssText = `
      position:fixed; inset:0; z-index:99999;
      background:rgba(0,0,0,.6); overflow:auto;
      padding:12px; direction:rtl; box-sizing:border-box;
    `;

    modal.innerHTML = `
      <div style="${cardStyle()}max-width:800px;margin:20px auto;background:#F5E9D5;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2>تفاصيل الموظف</h2>
          <button type="button" data-close-details style="${btnStyle("#6c757d")}">إغلاق</button>
        </div>

        <div style="${cardStyle()}">
          <h3>${esc(employee.full_name || "بدون اسم")}</h3>
          <p>الرقم الوظيفي: ${esc(employee.employee_number || "—")}</p>
          <p>الهاتف: ${esc(employee.phone || "غير مسجل")}</p>
          <p>الفرع: ${esc(branchName(employee.branch_id))}</p>
          <p>الحالة: ${employee.is_active ? "نشط" : "غير نشط"}</p>
        </div>

        <div style="${cardStyle()}">
          <h3>سجل جلسات الدوام</h3>
          <div id="employeeDetailSessions">جارٍ التحميل...</div>
        </div>

        <div style="${cardStyle()}">
          <h3>سجل الحضور والانصراف</h3>
          <div id="employeeDetailMovements">جارٍ التحميل...</div>
        </div>

        <div style="${cardStyle()}">
          <h3>الإجازات المسجلة</h3>
          <div id="employeeDetailLeaves">جارٍ التحميل...</div>
        </div>

        ${canCreate ? `
          <div style="${cardStyle()}">
            <h3 id="leaveFormTitle">تسجيل إجازة جديدة</h3>

            <form id="employeeLeaveForm">
              <input type="hidden" id="employeeLeaveId">

              <label>نوع الإجازة</label>
              <select id="employeeLeaveType" required style="${inputStyle()}">
                <option value="monthly">شهرية</option>
                <option value="personal">شخصية</option>
                <option value="sick">مرضية</option>
                <option value="annual">سنوية</option>
              </select>

              <label>طريقة الإجازة</label>
              <select id="employeeLeaveDuration" required style="${inputStyle()}">
                <option value="days">بالأيام</option>
                <option value="hours">بالساعات</option>
              </select>

              <label>تاريخ الإجازة / البداية</label>
              <input id="employeeLeaveStartDate" type="date" required style="${inputStyle()}">

              <div id="leaveEndDateBox">
                <label>تاريخ النهاية</label>
                <input id="employeeLeaveEndDate" type="date" required style="${inputStyle()}">
              </div>

              <div id="leaveHoursBox" style="display:none;">
                <label>ساعة البداية</label>
                <input id="employeeLeaveStartTime" type="time" style="${inputStyle()}">

                <label>ساعة النهاية</label>
                <input id="employeeLeaveEndTime" type="time" style="${inputStyle()}">
              </div>

              <label>السبب (اختياري)</label>
              <textarea id="employeeLeaveReason" rows="3" style="${inputStyle()}"></textarea>

              <button id="employeeLeaveSave" type="submit" style="${btnStyle("#198754")}">
                حفظ الإجازة
              </button>

              ${canEdit ? `
                <button type="button" data-reset-leave style="${btnStyle("#6c757d")}">
                  إلغاء التعديل
                </button>
              ` : ""}
              <p id="employeeLeaveMessage"></p>
            </form>
          </div>
        ` : ""}
      </div>
    `;

    document.body.appendChild(modal);

    const byId = id => document.getElementById(id);

    function resetLeaveForm() {
      byId("employeeLeaveForm")?.reset();
      byId("employeeLeaveId").value = "";
      byId("leaveFormTitle").textContent = "تسجيل إجازة جديدة";
      byId("employeeLeaveSave").textContent = "حفظ الإجازة";
      setLeaveMode();
    }

    function setLeaveMode() {
      if (!canCreate) return;

      const hoursMode = byId("employeeLeaveDuration").value === "hours";

      byId("leaveHoursBox").style.display = hoursMode ? "block" : "none";
      byId("leaveEndDateBox").style.display = hoursMode ? "none" : "block";

      byId("employeeLeaveEndDate").required = !hoursMode;
      byId("employeeLeaveStartTime").required = hoursMode;
      byId("employeeLeaveEndTime").required = hoursMode;

      if (hoursMode) {
        byId("employeeLeaveEndDate").value =
          byId("employeeLeaveStartDate").value;
      }
    }

    async function loadEmployeeDetails() {
      const [sessionsResult, movementsResult, leavesResult] =
        await Promise.all([
          db.from("attendance_sessions")
            .select("*")
            .eq("employee_id", employee.id)
            .order("started_at", { ascending: false })
            .limit(300),

          db.from("attendance_records")
            .select("*")
            .eq("employee_id", employee.id)
            .order("recorded_at", { ascending: false })
            .limit(500),

          db.from("employee_leaves")
            .select("*")
            .eq("employee_id", employee.id)
            .order("start_date", { ascending: false })
            .limit(300)
        ]);

      if (sessionsResult.error) throw sessionsResult.error;
      if (movementsResult.error) throw movementsResult.error;
      if (leavesResult.error) throw leavesResult.error;

      const sessions = sessionsResult.data || [];
      const movements = movementsResult.data || [];
      const leaves = leavesResult.data || [];

      byId("employeeDetailSessions").innerHTML =
        sessions.map(item => {
          const seconds = Math.max(0, Number(item.duration_seconds) || 0);
          const duration = Math.floor(seconds / 3600) + " ساعة و" +
            Math.floor((seconds % 3600) / 60) + " دقيقة";

          return `
            <div style="border-bottom:1px solid #ddd;padding:10px;">
              <strong>${item.status === "open" ? "جلسة مفتوحة" : "جلسة منتهية"}</strong>
              <p>بدء الدوام: ${esc(formatDate(item.started_at))}</p>
              <p>انتهاء الدوام: ${item.ended_at ? esc(formatDate(item.ended_at)) : "لم ينتهِ بعد"}</p>
              <p>المدة: ${item.duration_seconds != null ? duration : "غير متوفرة"}</p>
              <p>إغلاق تلقائي: ${item.auto_closed ? "نعم" : "لا / غير مسجل"}</p>
            </div>
          `;
        }).join("") || "<p>لا توجد جلسات دوام.</p>";

      byId("employeeDetailMovements").innerHTML =
        movements.map(item => `
          <div style="border-bottom:1px solid #ddd;padding:10px;">
            <strong>${item.attendance_type === "check_in" ? "بدء الدوام" : "إنهاء الدوام"}</strong>
            <p>الوقت: ${esc(formatDate(item.recorded_at))}</p>
            <p>دقة الموقع: ${item.accuracy == null ? "غير متوفرة" : esc(item.accuracy) + " متر"}</p>
          </div>
        `).join("") || "<p>لا توجد حركات مسجلة.</p>";

      byId("employeeDetailLeaves").innerHTML =
        leaves.map(item => {
          const types = {
            monthly: "شهرية",
            personal: "شخصية",
            sick: "مرضية",
            annual: "سنوية"
          };

          return `
            <div style="border-bottom:1px solid #ddd;padding:10px;">
              <strong>${esc(types[item.leave_type] || item.leave_type)}</strong>
              <p>الحالة: ${item.status === "cancelled" ? "ملغاة" : "فعالة"}</p>
              <p>المدة: ${item.duration_type === "hours" ? "بالساعات" : "بالأيام"}</p>
              <p>من: ${esc(item.start_date)} ${item.start_time ? esc(item.start_time) : ""}</p>
              <p>إلى: ${esc(item.end_date)} ${item.end_time ? esc(item.end_time) : ""}</p>
              <p>السبب: ${esc(item.reason || "غير محدد")}</p>

              ${canEdit && item.status === "active" ? `
                <button type="button" data-edit-leave="${esc(item.id)}"
                  style="${btnStyle("#0d6efd")}">تعديل</button>
                <button type="button" data-cancel-leave="${esc(item.id)}"
                  style="${btnStyle("#dc3545")}">إلغاء الإجازة</button>
              ` : ""}
            </div>
          `;
        }).join("") || "<p>لا توجد إجازات مسجلة.</p>";

      modal._leaves = leaves;
    }

    modal.addEventListener("change", event => {
      if (event.target.id === "employeeLeaveDuration") setLeaveMode();

      if (
        event.target.id === "employeeLeaveStartDate" &&
        byId("employeeLeaveDuration")?.value === "hours"
      ) {
        byId("employeeLeaveEndDate").value = event.target.value;
      }
    });

    modal.addEventListener("click", async event => {
      if (event.target.closest("[data-close-details]")) {
        modal.remove();
        return;
      }

      if (event.target.closest("[data-reset-leave]")) {
        resetLeaveForm();
        return;
      }

      const editButton = event.target.closest("[data-edit-leave]");
      if (editButton && canEdit) {
        const leave = (modal._leaves || []).find(
          item => item.id === editButton.dataset.editLeave
        );
        if (!leave) return;

        byId("employeeLeaveId").value = leave.id;
        byId("employeeLeaveType").value = leave.leave_type;
        byId("employeeLeaveDuration").value = leave.duration_type;
        byId("employeeLeaveStartDate").value = leave.start_date;
        byId("employeeLeaveEndDate").value = leave.end_date;
        byId("employeeLeaveStartTime").value = leave.start_time || "";
        byId("employeeLeaveEndTime").value = leave.end_time || "";
        byId("employeeLeaveReason").value = leave.reason || "";

        byId("leaveFormTitle").textContent = "تعديل الإجازة";
        byId("employeeLeaveSave").textContent = "حفظ التعديلات";
        setLeaveMode();
        byId("employeeLeaveForm").scrollIntoView({behavior:"smooth"});
        return;
      }

      const cancelButton = event.target.closest("[data-cancel-leave]");
      if (cancelButton && canEdit) {
        if (!confirm("هل تريد إلغاء هذه الإجازة؟")) return;

        cancelButton.disabled = true;

        const { error } = await db.from("employee_leaves")
          .update({status:"cancelled"})
          .eq("id", cancelButton.dataset.cancelLeave);

        if (error) {
          alert("تعذر إلغاء الإجازة: " + error.message);
          cancelButton.disabled = false;
          return;
        }

        await loadEmployeeDetails();
        alert("تم إلغاء الإجازة.");
      }
    });

    if (canCreate) {
      byId("employeeLeaveForm").addEventListener("submit", async event => {
        event.preventDefault();

        const message = byId("employeeLeaveMessage");
        const saveButton = byId("employeeLeaveSave");
        const duration = byId("employeeLeaveDuration").value;
        const startDate = byId("employeeLeaveStartDate").value;
        const endDate = duration === "hours"
          ? startDate
          : byId("employeeLeaveEndDate").value;

        const startTime = duration === "hours"
          ? byId("employeeLeaveStartTime").value : null;
        const endTime = duration === "hours"
          ? byId("employeeLeaveEndTime").value : null;

        if (!startDate || !endDate || (duration === "hours" &&
            (!startTime || !endTime || startTime >= endTime))) {
          message.textContent = "تحقق من التاريخ والساعات المدخلة.";
          return;
        }

        if (duration === "days" && startDate > endDate) {
          message.textContent = "تاريخ النهاية يجب ألا يسبق البداية.";
          return;
        }

        saveButton.disabled = true;

        try {
          const {data: authData, error: authError} = await db.auth.getUser();
          if (authError || !authData?.user) throw new Error("تعذر التحقق من المستخدم.");

          const payload = {
            employee_id: employee.id,
            leave_type: byId("employeeLeaveType").value,
            duration_type: duration,
            start_date: startDate,
            end_date: endDate,
            start_time: startTime,
            end_time: endTime,
            reason: byId("employeeLeaveReason").value.trim() || null
          };

          const leaveId = byId("employeeLeaveId").value;
          let result;

          if (leaveId && canEdit) {
            result = await db.from("employee_leaves")
              .update(payload).eq("id", leaveId);
          } else {
            payload.created_by = authData.user.id;
            result = await db.from("employee_leaves").insert(payload);
          }

          if (result.error) throw result.error;

          message.textContent = "تم حفظ الإجازة بنجاح.";
          message.style.color = "green";
          resetLeaveForm();
          await loadEmployeeDetails();

        } catch (error) {
          message.textContent = "تعذر حفظ الإجازة: " + error.message;
          message.style.color = "red";
        } finally {
          saveButton.disabled = false;
        }
      });

      setLeaveMode();
    }

    try {
      await loadEmployeeDetails();
    } catch (error) {
      byId("employeeDetailSessions").textContent = "تعذر التحميل: " + error.message;
      byId("employeeDetailMovements").textContent = "تعذر التحميل: " + error.message;
      byId("employeeDetailLeaves").textContent = "تعذر التحميل: " + error.message;
    }
  }


  // =====================================
  // تنسيقات الواجهة
  // =====================================

 
function pageStyle() {
  return `
    direction: rtl;
    text-align: right;
    font-family: Tahoma, Arial, sans-serif;
    width: 100%;
    max-width: 1000px;
    margin: 15px auto;
    padding: 15px;
    box-sizing: border-box;
    color: #49372F;
    background: #F5E9D5;
    border-radius: 20px;
  `;
}

function btnStyle(color = "#B52328") {
  return `
    background: ${color === "#1769aa" ? "#B52328" : color};
    color: white;
    border: 0;
    border-radius: 12px;
    padding: 12px 16px;
    margin: 5px;
    cursor: pointer;
    font-size: 15px;
    font-weight: bold;
    font-family: Tahoma, Arial, sans-serif;
  `;
}

function inputStyle() {
  return `
    width: 100%;
    padding: 12px;
    margin: 7px 0;
    border: 1px solid #E4D5C0;
    border-radius: 10px;
    box-sizing: border-box;
    font-size: 15px;
    background: #FFFCF6;
    color: #49372F;
    font-family: Tahoma, Arial, sans-serif;
  `;
}

function cardStyle() {
  return `
    background: #FFFCF6;
    border: 1px solid #EADCC7;
    border-radius: 16px;
    padding: 16px;
    margin: 12px 0;
    box-shadow: 0 5px 16px rgba(90,55,30,0.08);
    box-sizing: border-box;
    color: #49372F;
  `;
}


  function showMessage(text, color = "red") {
    if (!message) return;

    message.textContent = text;
    message.style.color = color;
  }

  // =====================================
  // إيقاف متابعة GPS والمؤقتات
  // =====================================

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

    if (attendanceTimerInterval !== null) {
      clearInterval(attendanceTimerInterval);
    }

    if (attendanceRefreshInterval !== null) {
      clearInterval(attendanceRefreshInterval);
    }

    attendanceTimerInterval = null;
    attendanceRefreshInterval = null;
    currentAttendanceStartedAt = null;
  }

  // =====================================
  // إرسال الموقع وتنفيذ بصمة الدوام
  // =====================================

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
        detail =
          response.error ||
          response.message ||
          response.details ||
          detail;
      } catch (_) {}
    }

    throw new Error(detail);
  }

  if (!data || data.success !== true) {
    throw new Error(
      data?.error ||
      data?.message ||
      "لم يؤكد النظام نجاح العملية"
    );
  }

  return data;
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
    const { data: lastRecord, error } = await db
      .from("attendance_records")
      .select("attendance_type, recorded_at")
      .eq("employee_id", employeeId)
      .order("recorded_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    const isWorking =
      lastRecord?.attendance_type === "check_in";

    if (isWorking) {
      currentAttendanceStartedAt = lastRecord.recorded_at;

      state.textContent = "أنت على رأس الدوام";
      state.style.color = "green";

      startTime.textContent = formatDate(lastRecord.recorded_at);
      duration.textContent =
        formatAttendanceDuration(lastRecord.recorded_at);

    } else {
      currentAttendanceStartedAt = null;

      state.textContent = "لا يوجد دوام مفتوح حالياً";
      state.style.color = "#b7791f";

      startTime.textContent = "—";
      duration.textContent = "00:00:00";
    }

    if (checkInButton) {
      checkInButton.disabled = isWorking;
      checkInButton.style.opacity = isWorking ? "0.5" : "1";
      checkInButton.style.cursor = isWorking ? "not-allowed" : "pointer";
    }

    if (checkOutButton) {
      checkOutButton.disabled = !isWorking;
      checkOutButton.style.opacity = isWorking ? "1" : "0.5";
      checkOutButton.style.cursor = isWorking ? "pointer" : "not-allowed";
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
    console.error("Attendance records refresh error:", error);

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

    } catch (error) {
      console.error("Attendance action error:", error);

      if (gpsStatus) {
        gpsStatus.textContent =
          error.message || "تعذر تنفيذ البصمة";

        gpsStatus.style.color = "red";
      }

      } finally {
      if (button) {
        button.textContent =
          action === "check_in"
            ? "بصمة بدء الدوام"
            : "بصمة إنهاء الدوام";
      }

      if (employeeId && panelPrefix) {
        await refreshAttendancePanel(employeeId, panelPrefix);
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
      if (gpsStatus) {
        gpsStatus.textContent = "الجهاز لا يدعم تحديد الموقع";
        gpsStatus.style.color = "red";
      }
      return;
    }

    if (gpsStatus) {
      gpsStatus.textContent = "بانتظار إذن الموقع...";
      gpsStatus.style.color = "#1769aa";
    }

    employeeWatchId = navigator.geolocation.watchPosition(
      position => {
        sendEmployeeLocation(position, gpsStatus);
      },
      error => {
        console.error("GPS watch error:", error);

        if (gpsStatus) {
          gpsStatus.textContent = "تعذر تحديد الموقع";
          gpsStatus.style.color = "red";
        }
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

  // عرض مدة الدوام الحالية
  function formatAttendanceDuration(startedAt) {
    if (!startedAt) return "00:00:00";

    const seconds = Math.max(
      0,
      Math.floor(
        (Date.now() - new Date(startedAt).getTime()) / 1000
      )
    );

    const hours = String(Math.floor(seconds / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    const remaining = String(seconds % 60).padStart(2, "0");

    return hours + ":" + minutes + ":" + remaining;
  }

  // =====================================
  // لوحة المدير العام
  // =====================================
  function showAdminPanel() {
    stopEmployeeGps();

    if (!loginBox) return;

    loginBox.innerHTML = `
      <div style="${pageStyle()}">

        <h2>لوحة المدير العام</h2>
        <p>نظام الحضور والانصراف - شركة طعمية للمطاعم</p>

        <hr>

        <h3>إضافة موظف جديد</h3>

        <form id="createEmployeeForm">
          <label>اسم الموظف</label>
          <input id="employeeName" required style="${inputStyle()}" placeholder="الاسم الكامل">

          <label>الرقم الوظيفي</label>
          <input id="newEmployeeNumber" required style="${inputStyle()}" placeholder="الرقم الوظيفي">

          <label>رقم الهاتف</label>
          <input id="employeePhone" style="${inputStyle()}" placeholder="رقم الهاتف">

          <label>كلمة المرور</label>
          <input id="employeePassword" type="password" minlength="6" required style="${inputStyle()}" placeholder="كلمة المرور">

          <label>الفرع</label>
          <select id="employeeBranch" required style="${inputStyle()}">
            <option value="">اختر الفرع</option>
            ${branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}
          </select>

          <button id="createEmployeeButton" type="submit" style="${btnStyle("#198754")}">
            إضافة الموظف
          </button>
        </form>

        <p id="employeeMessage"></p>

        <hr>

        <h3>إنشاء حساب مدير فرع</h3>

        <form id="createManagerForm">
          <label>اسم مدير الفرع</label>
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
<button
  type="button"
  data-open-employee-details="${esc(employee.id)}"
  style="${btnStyle("#6c757d")}">
  تفاصيل الموظف
</button>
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

          ${employee.is_active === false ? `
            <button
              type="button"
              data-delete-employee="${esc(employee.id)}"
              style="${btnStyle("#8b0000")}">
              حذف نهائي
            </button>
          ` : ""}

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
   employeeList.addEventListener("click", event => {
  const button = event.target.closest("[data-open-employee-details]");
  if (!button) return;

  const employee = allAdminEmployees.find(
    e => String(e.id) === String(button.dataset.openEmployeeDetails)
  );

  if (employee) {
    openEmployeeDetails(employee, {
      canCreate: true,
      canEdit: true
    });
  }
}); employeeList.addEventListener("click", async event => {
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
    // الحذف النهائي للموظف المعطل
    employeeList.addEventListener("click", async event => {
      const button = event.target.closest("[data-delete-employee]");
      if (!button) return;

      const employeeId = button.dataset.deleteEmployee;
      const employee = allAdminEmployees.find(e => e.id === employeeId);

      if (!employee) {
        alert("لم يتم العثور على الموظف");
        return;
      }

      if (employee.is_active !== false) {
        alert("يجب تعطيل حساب الموظف أولاً");
        return;
      }

      const confirmed = confirm(
        "تحذير: سيتم حذف حساب الدخول والبيانات الشخصية والإجازات والشفتات والموقع.\n\nستبقى سجلات البصمات والتقارير التاريخية محفوظة.\n\nهل تريد المتابعة؟"
      );

      if (!confirmed) return;

      const verification = prompt(
        "للتأكيد، اكتب الرقم الوظيفي للموظف:\n" +
        employee.employee_number
      );

      if (verification !== employee.employee_number) {
        alert("الرقم الوظيفي غير مطابق. تم إلغاء الحذف.");
        return;
      }

      const finalConfirm = confirm(
        "هل أنت متأكد من تنفيذ الحذف النهائي؟ لا يمكن التراجع عن هذه العملية."
      );

      if (!finalConfirm) return;

      button.disabled = true;
      button.textContent = "جارٍ الحذف...";

      try {
        const { data, error } = await db.functions.invoke(
          "delete-employee",
          {
            body: {
              employee_id: employeeId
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
                response.details ||
                response.message ||
                detail;
            } catch (_) {}
          }

          throw new Error(detail);
        }

        if (!data || !data.success) {
          throw new Error("استجابة الخادم: " + JSON.stringify(data));
} 
        alert(data.message || "تم حذف الحساب بنجاح");
        await loadAdminEmployees();

      } catch (error) {
        console.error("Delete employee error:", error);
        alert("تعذر إتمام الحذف: " + error.message);
        button.disabled = false;
        button.textContent = "حذف نهائي";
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
          "Creat-maneger",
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
<button id="managerCheckInButton" disabled style="${btnStyle("#198754")}">
            بصمة بدء الدوام
          </button>
<button id="managerCheckOutButton" disabled style="${btnStyle("#dc3545")}">
        
            بصمة إنهاء الدوام
          </button>

          <p>حالة الدوام: <strong id="managerAttendanceState">جارٍ التحميل...</strong></p>
          <p>وقت بدء الدوام: <span id="managerAttendanceStartTime">—</span></p>
          <p>مدة الدوام: <span id="managerAttendanceDuration">00:00:00</span></p>
          <p id="managerGpsStatus">جارٍ التحقق من الموقع...</p>
        </div>

        <button id="logoutButton" style="${btnStyle("#dc3545")}">
          تسجيل الخروج
        </button>

        <hr>

 <div class="managerSection" id="home">
  <h3>الرئيسية</h3>
  <div id="managerStats">جارٍ تحميل الإحصائيات...</div>
</div>

<div class="managerSection" id="employees">
  <h3>الموظفون</h3>
  <div id="employeesContent">جارٍ تحميل الموظفين...</div>
</div>

<div class="managerSection" id="attendance">
  <h3>الحضور والانصراف</h3>
  <div id="attendanceContent">جارٍ تحميل الحضور...</div>
</div>

<div class="managerSection" id="locations">
  <h3>مواقع الموظفين</h3>
  <div id="locationsContent">جارٍ تحميل المواقع...</div>
</div>

<div class="managerSection" id="photos">
  <h3>صور الإثبات</h3>
  <div id="photosContent">جارٍ تحميل الصور...</div>
</div>

<div class="managerSection" id="reports">
  <h3>التقارير</h3>
  <div id="reportsContent">جارٍ تحميل التقارير...</div>
</div>

<div class="managerSection" id="shifts">
  <h3>الشفتات والساعات</h3>
  <div id="shiftsContent">جارٍ تحميل الشفتات...</div>
</div>
      </div>
    `;

    document.getElementById("logoutButton").onclick = logout;

    const managerGpsStatus = document.getElementById("managerGpsStatus");
    const managerCheckInButton = document.getElementById("managerCheckInButton");
    const managerCheckOutButton = document.getElementById("managerCheckOutButton");

    managerCheckInButton.onclick = () =>
      performAttendanceAction(
        "check_in",
        managerGpsStatus,
        managerCheckInButton,
        managerEmployee.id,
        "manager"
      );

    managerCheckOutButton.onclick = () =>
      performAttendanceAction(
        "check_out",
        managerGpsStatus,
        managerCheckOutButton,
        managerEmployee.id,
        "manager"
      );

    startEmployeeGps(managerGpsStatus);
refreshAttendancePanel(managerEmployee.id, "manager");

    document.querySelectorAll(".navBtn").forEach(button => {
      button.addEventListener("click", () => {
        currentSection = button.dataset.section;
        renderSection();
      });
    });
    async function loadData() {
      // تحميل بيانات الفرع
      const { data: employees, error: employeesError } = await db
        .from("employees")
        .select("*")
        .eq("branch_id", profile.branch_id)
        .order("full_name");

      if (employeesError) throw employeesError;
const employeesContainer = document.getElementById("employeesContent");

if (employeesContainer) {
  employeesContainer.onclick = event => {
    const button = event.target.closest("[data-manager-employee-details]");
    if (!button) return;

    const employeeId = button.dataset.managerEmployeeDetails;

    const employee = employees.find(
      item => String(item.id) === String(employeeId)
    );

    if (employee) {
      openEmployeeDetails(employee, {
        canCreate: true,
        canEdit: false
      });
    }
  };
}
      const { data: shifts, error: shiftsError } = await db
        .from("branch_shift_templates")
        .select("*")
        .eq("branch_id", profile.branch_id);

      if (shiftsError) throw shiftsError;

 const { data: attendance, error: attendanceError } = await db
  .from("attendance_records")
  .select("*, employees(full_name, employee_number)")
  .in("employee_id", employees.map(employee => employee.id))
  .order("recorded_at", { ascending: false })
  .limit(500);

      if (attendanceError) throw attendanceError;

      const { data: locations, error: locationsError } = await db
        .from("employee_location_status")
        .select("*, employees(full_name, employee_number)")
        .eq("branch_id", profile.branch_id);

      if (locationsError) throw locationsError;

      const branchAttendance = (attendance || []).filter(
        item => item.employees && employees.some(
          employee => employee.id === item.employee_id
        )
      );

      const today = localDate();

      const todayAttendance = branchAttendance.filter(
        item => localDate(item.recorded_at) === today
      );

      const insideCount = (locations || []).filter(
        item => item.is_inside
      ).length;

      const stats = document.getElementById("managerStats");

      if (stats) {
        stats.innerHTML = `
          <div style="${cardStyle()}">
            <h3>عدد الموظفين</h3>
            <strong>${employees.length}</strong>
          </div>
          <div style="${cardStyle()}">
            <h3>الموظفون النشطون</h3>
            <strong>${employees.filter(item => item.is_active).length}</strong>
          </div>
          <div style="${cardStyle()}">
            <h3>حركات اليوم</h3>
            <strong>${todayAttendance.length}</strong>
          </div>
          <div style="${cardStyle()}">
            <h3>داخل الفرع</h3>
            <strong>${insideCount}</strong>
          </div>
        `;
      }

      renderEmployees(employees);
      renderAttendance(branchAttendance);
      renderLocations(locations || []);
      renderPhotos(branchAttendance);
      renderReports(branchAttendance);
      renderShifts(shifts || []);
    }

    function employeeName(item) {
      return esc(item?.full_name || "غير معروف");
    }

    function employeeNumber(item) {
      return esc(item?.employee_number || "—");
    }

    function renderEmployees(employees) {
     
 const container = document.getElementById("employeesContent");
      if (!container) return;

      container.innerHTML = employees.map(employee => `
        <div style="${cardStyle()}">
          <strong>${employeeName(employee)}</strong>
          <p>الرقم الوظيفي: ${employeeNumber(employee)}</p>
          <p>الحالة: ${employee.is_active ? "نشط" : "غير نشط"}</p>
<button
  type="button"
  data-manager-employee-details="${esc(employee.id)}"
  style="${btnStyle("#6c757d")}">
  تفاصيل الموظف
</button>
 
        </div>
      `).join("") || "<p>لا يوجد موظفون في هذا الفرع.</p>";
    }

function renderAttendance(records) {
  const container = document.getElementById("attendanceContent");
  if (!container) return;

  container.innerHTML = records.map(record => `
    <div style="${cardStyle()}">
      <strong>${employeeName(record.employees)}</strong>
      <p>الرقم الوظيفي: ${employeeNumber(record.employees)}</p>
      <p>الحركة: ${record.attendance_type === "check_in" ? "بدء الدوام" : "إنهاء الدوام"}</p>
      <p>الوقت: ${esc(record.recorded_at || "—")}</p>
    </div>
  `).join("") || "<p>لا توجد حركات حضور وانصراف.</p>";
}

    function renderLocations(locations) {
      const container = document.getElementById("locationsContent");
      if (!container) return;

      container.innerHTML = locations.map(location => `
        <div style="${cardStyle()}">
          <strong>${employeeName(location.employees)}</strong>
          <p>الحالة: ${location.is_inside ? "داخل الفرع" : "خارج الفرع"}</p>
          <p>آخر تحديث: ${esc(location.last_seen_at || "—")}</p>
        </div>
      `).join("") || "<p>لا توجد بيانات مواقع.</p>";
    }

    function renderPhotos(records) {
      const container = document.getElementById("photosContent");
      if (!container) return;

      const photos = records.filter(record => record.selfie_url);

      container.innerHTML = photos.map(record => `
        <div style="${cardStyle()}">
          <strong>${employeeName(record.employees)}</strong>
          <p>${record.attendance_type === "check_in" ? "بدء الدوام" : "إنهاء الدوام"}</p>
          <img
            src="${esc(record.selfie_url)}"
            alt="صورة إثبات الحضور"
            style="max-width:180px;border-radius:8px"
          >
        </div>
      `).join("") || "<p>لا توجد صور إثبات.</p>";
    }

    function renderReports(records) {
      const container = document.getElementById("reportsContent");
      if (!container) return;

      const grouped = {};

      records.forEach(record => {
        const name = record.employees?.full_name || "غير معروف";
        if (!grouped[name]) grouped[name] = [];
        grouped[name].push(record);
      });

      container.innerHTML = Object.entries(grouped).map(([name, items]) => `
        <div style="${cardStyle()}">
          <strong>${esc(name)}</strong>
          <p>عدد الحركات المسجلة: ${items.length}</p>
        </div>
      `).join("") || "<p>لا توجد بيانات تقارير.</p>";
    }

    function renderShifts(shifts) {
      const container = document.getElementById("shiftsContent");
      if (!container) return;

      container.innerHTML = shifts.map(shift => `
        <div style="${cardStyle()}">
          <strong>${esc(shift.name || "وردية")}</strong>
          <p>من: ${esc(shift.start_time || "—")}</p>
          <p>إلى: ${esc(shift.end_time || "—")}</p>
        </div>
      `).join("") || "<p>لا توجد ورديات مسجلة.</p>";
    }

    function renderSection() {
      document.querySelectorAll(".managerSection").forEach(section => {
        section.style.display =
          section.id === currentSection ? "block" : "none";
      });

      document.querySelectorAll(".navBtn").forEach(button => {
        button.classList.toggle(
          "active",
          button.dataset.section === currentSection
        );
      });
    }

    await loadData();
    renderSection();
  }

  async function showEmployeePage(user, profile) {
    try {
      const { data: employee, error } = await db
        .from("employees")
        .select("id, user_id, full_name, employee_number, phone, branch_id, is_active")
        .or(`user_id.eq.${user.id},id.eq.${user.id}`)
        .maybeSingle();

      if (error) throw error;

      if (!employee) {
        throw new Error("لا يوجد سجل موظف مرتبط بهذا الحساب.");
      }

      if (!employee.is_active) {
        throw new Error("هذا الحساب غير نشط. يرجى مراجعة الإدارة.");
      }

      loginBox.innerHTML = `
        <div style="${pageStyle()}">
          <div style="${cardStyle()}">
            <h2>مرحباً ${esc(employee.full_name)}</h2>
            <p>الرقم الوظيفي: ${esc(employee.employee_number)}</p>
            <button id="logoutButton" style="${btnStyle()}">تسجيل الخروج</button>
          </div>

          <div style="${cardStyle()}">
            <h3>الحضور والانصراف</h3>

          <button
  id="checkInButton"
  disabled
  style="${btnStyle()}"
>بصمة بدء الدوام</button>

         <button
  id="checkOutButton"
  disabled
  style="${btnStyle()}"
>بصمة إنهاء الدوام</button>

            <p>
              حالة الدوام:
              <strong id="employeeAttendanceState">جارٍ التحميل...</strong>
            </p>

            <p>
              وقت بدء الدوام:
              <span id="employeeAttendanceStartTime">—</span>
            </p>

            <p>
              مدة الدوام:
              <span id="employeeAttendanceDuration">00:00:00</span>
            </p>

            <p id="employeeGpsStatus">جارٍ التحقق من الموقع...</p>
          </div>
        </div>
      `;

      document.getElementById("logoutButton").onclick = logout;

      const gpsStatus = document.getElementById("employeeGpsStatus");
      const checkInButton = document.getElementById("checkInButton");
      const checkOutButton = document.getElementById("checkOutButton");

       checkInButton.onclick = () => {
        performAttendanceAction(
          "check_in",
          gpsStatus,
          checkInButton,
          employee.id,
          "employee"
        );
      };

      checkOutButton.onclick = () => {
        performAttendanceAction(
          "check_out",
          gpsStatus,
          checkOutButton,
          employee.id,
          "employee"
        );
      };

      startEmployeeGps(gpsStatus);
      refreshAttendancePanel(employee.id, "employee"); 

    } catch (error) {
     loginBox.innerHTML = `
        <div style="${pageStyle()}">
          <div style="${cardStyle()}">
            <h3>تعذر فتح صفحة الموظف</h3>
            <p>${esc(error.message || "حدث خطأ غير معروف")}</p>
            <button id="logoutButton" style="${btnStyle()}">
              تسجيل الخروج
            </button>
          </div>
        </div>
      `;

      const logoutButton = document.getElementById("logoutButton");
      if (logoutButton) logoutButton.onclick = logout;
    }
  }

  async function showUserPage(user) {
    const { data: profile, error } = await db
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!profile) {
      throw new Error("لم يتم العثور على بيانات المستخدم.");
    }

    if (profile.role === "admin") {
      await showAdminPanel(profile);
    } else if (profile.role === "manager") {
      await showManagerPanel(profile);
    } else {
      await showEmployeePage(user, profile);
    }
  }

  if (form) {
    form.addEventListener("submit", async function (event) {
      event.preventDefault();

      const employeeNumber = numberInput.value.trim();
      const password = passwordInput.value;

      if (!employeeNumber || !password) {
        alert("يرجى إدخال الرقم الوظيفي وكلمة المرور.");
        return;
      }

      const email = employeeNumber === "1994"
        ? "shatnawikhaled100@gmail.com"
        : `emp${employeeNumber}@tameyeh.local`;

      status.textContent = "جارٍ تسجيل الدخول...";

      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) {
        status.textContent = "فشل تسجيل الدخول: " + error.message;
        return;
      }

      try {
        await showUserPage(data.user);
      } catch (pageError) {
        status.textContent = pageError.message || "تعذر فتح الصفحة.";
      }
    });
  }

  if (forgotPassword) {
    forgotPassword.addEventListener("click", function (event) {
      event.preventDefault();
      alert("يرجى التواصل مع الإدارة لإعادة تعيين كلمة المرور.");
    });
  }

  async function restoreSession() {
    const { data, error } = await db.auth.getSession();

    if (error) {
      status.textContent = "تعذر التحقق من الجلسة.";
      return;
    }

    const session = data.session;

    if (session?.user) {
      try {
        await showUserPage(session.user);
      } catch (pageError) {
        status.textContent = pageError.message || "تعذر استعادة الجلسة.";
      }
    }
  }

  restoreSession();
});