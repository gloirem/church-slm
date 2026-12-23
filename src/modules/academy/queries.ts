import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { AcademyDashboard, AcademyTab, Balance, CourseResult } from "./model";

type Supabase = NonNullable<MembersAccess["supabase"]>;
const fullName = (row: { first_name: string; last_name: string }) => `${row.first_name} ${row.last_name}`;

/** The catalogue every Academy screen needs. */
async function catalogue(supabase: Supabase, organizationId: string) {
  const [settings, schools, programmes, courses] = await Promise.all([
    supabase.from("academy_settings").select("student_prefix, certificate_prefix, default_pass_mark, grade_bands, applications_open, certificate_requires_payment, finance_account_id").eq("organization_id", organizationId).maybeSingle(),
    supabase.from("academy_schools").select("id, code, name, description, active").eq("organization_id", organizationId).order("name"),
    supabase.from("academy_programmes").select("id, school_id, code, title, description, open_to_external, status").eq("organization_id", organizationId).order("title"),
    supabase.from("academy_courses").select("id, school_id, code, title, description, objectives, duration_hours, pass_mark, min_lesson_percent, min_attendance_percent, open_to_external, status").eq("organization_id", organizationId).order("code"),
  ]);
  return {
    settings: settings.data ?? null,
    schools: schools.data ?? [],
    programmes: programmes.data ?? [],
    courses: courses.data ?? [],
  };
}

/** The Academy workspace, one tab at a time. */
export async function loadAcademy(access: MembersAccess, tab: AcademyTab, options: { personQuery: string; studentQuery: string }) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const base = await catalogue(supabase, organizationId);
  const want = (...tabs: AcademyTab[]) => tabs.includes(tab);
  const empty = Promise.resolve({ data: [] as never[] });
  const [dashboard, links, prerequisites, students, applications, instructors, classes, classInstructors, enrolments, fees, payments, certificates, completed, programmeDone, signatories, accounts, people, announcements] =
    await Promise.all([
      want("overview") ? supabase.rpc("academy_dashboard", { p_organization_id: organizationId }) : Promise.resolve({ data: null }),
      want("catalogue") ? supabase.from("academy_programme_courses").select("id, programme_id, course_id, required, sort_order").eq("organization_id", organizationId).order("sort_order") : empty,
      want("catalogue") ? supabase.from("academy_prerequisites").select("id, course_id, required_course_id").eq("organization_id", organizationId) : empty,
      want("students", "finance", "certificates", "classes")
        ? (() => {
            let query = supabase.from("academy_students").select("id, student_number, first_name, last_name, external, branch_id, status, phone, email, profile_id, person_id").eq("organization_id", organizationId);
            const q = options.studentQuery.trim();
            if (q.length >= 2) query = query.or(`last_name.ilike.%${q.replace(/[%,()]/g, "")}%,first_name.ilike.%${q.replace(/[%,()]/g, "")}%,student_number.ilike.%${q.replace(/[%,()]/g, "")}%`);
            return query.order("last_name").limit(500);
          })()
        : empty,
      want("applications", "overview") ? supabase.from("academy_applications").select("id, first_name, last_name, phone, email, city, programme_id, course_id, motivation, church_background, status, decided_by_name, decision_note, student_id, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(200) : empty,
      want("instructors", "classes") ? supabase.from("academy_instructors").select("id, kind, branch_id, first_name, last_name, phone, email, qualifications, bio, status, approved_by_name, profile_id, invite_email, person_id").eq("organization_id", organizationId).order("last_name") : empty,
      want("classes", "certificates") ? supabase.from("academy_classes").select("id, course_id, branch_id, title, pace, delivery, starts_on, ends_on, place, capacity, self_enrol, status").eq("organization_id", organizationId).order("starts_on", { ascending: false, nullsFirst: false }) : empty,
      want("classes") ? supabase.from("academy_class_instructors").select("id, class_id, instructor_id, role").eq("organization_id", organizationId) : empty,
      want("classes") ? supabase.from("academy_enrolments").select("id, class_id, status").eq("organization_id", organizationId) : empty,
      want("finance") ? supabase.from("academy_fees").select("id, kind, course_id, programme_id, label, amount, currency, external_only, active").eq("organization_id", organizationId).order("kind") : empty,
      want("finance") ? supabase.from("academy_payments").select("id, student_id, receipt_number, amount, currency, received_on, method, reference, fin_status, received_by_name").eq("organization_id", organizationId).order("received_on", { ascending: false }).limit(100) : empty,
      want("certificates") ? supabase.from("academy_certificates").select("id, number, kind, student_id, student_name, title, final_grade, issued_on, status, status_reason, enrolment_id, programme_enrolment_id").eq("organization_id", organizationId).order("issued_on", { ascending: false }).limit(300) : empty,
      want("certificates") ? supabase.from("academy_enrolments").select("id, student_id, class_id, course_id, completed_on, final_grade, final_score").eq("organization_id", organizationId).eq("status", "completed").order("completed_on", { ascending: false }).limit(300) : empty,
      want("certificates") ? supabase.from("academy_programme_enrolments").select("id, student_id, programme_id, completed_on").eq("organization_id", organizationId).eq("status", "completed") : empty,
      want("certificates", "settings") ? supabase.from("academy_signatories").select("id, name, title, signature_path, sort_order, active").eq("organization_id", organizationId).order("sort_order") : empty,
      want("settings") ? supabase.rpc("academy_finance_accounts", { p_organization_id: organizationId }) : empty,
      want("students", "instructors") && options.personQuery.trim().length >= 2 ? supabase.rpc("academy_find_people", { p_organization_id: organizationId, p_query: options.personQuery.trim().slice(0, 60) }) : empty,
      want("overview") ? supabase.from("academy_announcements").select("id, class_id, title, body, by_name, created_at").eq("organization_id", organizationId).is("class_id", null).order("created_at", { ascending: false }).limit(10) : empty,
    ]);
  const matches = want("applications") && (applications.data ?? []).some((row) => row.status === "submitted") ? ((await supabase.rpc("academy_application_matches", { p_organization_id: organizationId })).data ?? []) : [];
  const accepted = want("applications") ? [...new Set((applications.data ?? []).map((row) => row.student_id).filter((id): id is string => Boolean(id)))] : [];
  const acceptedStudents = accepted.length ? ((await supabase.from("academy_students").select("id, external, phone, profile_id, branch_id").in("id", accepted)).data ?? []) : [];
  const studentRows = students.data ?? [];
  return {
    matches,
    acceptedStudents,
    ...base,
    dashboard: (dashboard.data ?? null) as unknown as AcademyDashboard | null,
    links: links.data ?? [],
    prerequisites: prerequisites.data ?? [],
    students: studentRows,
    studentName: new Map(studentRows.map((row) => [row.id, fullName(row)])),
    applications: applications.data ?? [],
    instructors: instructors.data ?? [],
    classes: classes.data ?? [],
    classInstructors: classInstructors.data ?? [],
    enrolments: enrolments.data ?? [],
    fees: fees.data ?? [],
    payments: payments.data ?? [],
    certificates: certificates.data ?? [],
    completed: completed.data ?? [],
    programmeDone: programmeDone.data ?? [],
    signatories: signatories.data ?? [],
    accounts: (accounts.data ?? []) as { id: string; name: string; kind: string }[],
    people: (people.data ?? []) as { id: string; name: string; branch_id: string; has_login: boolean; phone: string | null; email: string | null }[],
    announcements: announcements.data ?? [],
  };
}

/** One course with its content, for those who may edit it (catalogue managers, its instructors). */
export async function loadCourse(access: MembersAccess, courseId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: course } = await supabase.from("academy_courses").select("*").eq("id", courseId).maybeSingle();
  if (!course) return null;
  const [base, modules, lessons, resources, assessments, questions, prerequisites] = await Promise.all([
    catalogue(supabase, organizationId),
    supabase.from("academy_modules").select("id, title, sort_order").eq("course_id", courseId).order("sort_order"),
    supabase.from("academy_lessons").select("id, module_id, title, kind, body, video_url, duration_minutes, sort_order, published").eq("course_id", courseId).order("sort_order"),
    supabase.from("academy_resources").select("id, lesson_id, title, kind, mime_type, size_bytes, uploaded_by_name").eq("course_id", courseId).order("created_at"),
    supabase.from("academy_assessments").select("id, module_id, kind, title, instructions, max_score, weight, max_attempts, retake_rule, time_limit_minutes, file_allowed, required, published").eq("course_id", courseId).order("created_at"),
    supabase.from("academy_questions").select("id, assessment_id, kind, prompt, options, answer_key, points, sort_order").eq("organization_id", organizationId).order("sort_order"),
    supabase.from("academy_prerequisites").select("id, required_course_id").eq("course_id", courseId),
  ]);
  const assessmentIds = new Set((assessments.data ?? []).map((row) => row.id));
  return {
    ...base,
    course,
    modules: modules.data ?? [],
    lessons: lessons.data ?? [],
    resources: resources.data ?? [],
    assessments: assessments.data ?? [],
    questions: (questions.data ?? []).filter((row) => assessmentIds.has(row.assessment_id)),
    prerequisites: prerequisites.data ?? [],
  };
}

/** One class: instructors, students, sessions, attendance, grading, announcements, report. */
export async function loadClass(access: MembersAccess, classId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: klass } = await supabase.from("academy_classes").select("*").eq("id", classId).maybeSingle();
  if (!klass) return null;
  const [course, assigned, instructors, enrolments, sessions, attendance, assessments, submissions, announcements, report] = await Promise.all([
    supabase.from("academy_courses").select("id, code, title, pass_mark, min_lesson_percent, min_attendance_percent").eq("id", klass.course_id).maybeSingle(),
    supabase.from("academy_class_instructors").select("id, instructor_id, role, can_grade").eq("class_id", classId),
    supabase.from("academy_instructors").select("id, kind, branch_id, first_name, last_name, status, profile_id").eq("organization_id", organizationId).order("last_name"),
    supabase.from("academy_enrolments").select("id, student_id, status, enrolled_on, completed_on, final_score, final_grade, override_note, programme_enrolment_id, created_at").eq("class_id", classId).order("created_at"),
    supabase.from("academy_sessions").select("id, kind, topic, starts_at, ends_at, place, meeting_url, recording_url, status").eq("class_id", classId).order("starts_at", { ascending: false }),
    supabase.from("academy_attendance").select("id, session_id, enrolment_id, status").eq("organization_id", organizationId),
    supabase.from("academy_assessments").select("id, kind, title, max_score, weight, published").eq("course_id", klass.course_id).order("created_at"),
    supabase.from("academy_submissions").select("id, assessment_id, enrolment_id, attempt, status, text_answer, file_path, submitted_at, auto_score, score, feedback, graded_by_name, answers").eq("organization_id", organizationId).neq("status", "in_progress").order("submitted_at", { ascending: false }),
    supabase.from("academy_announcements").select("id, title, body, by_name, created_at").eq("class_id", classId).order("created_at", { ascending: false }),
    supabase.rpc("academy_class_report", { p_class: classId }),
  ]);
  const enrolmentRows = enrolments.data ?? [];
  const enrolmentIds = new Set(enrolmentRows.map((row) => row.id));
  const studentIds = [...new Set(enrolmentRows.map((row) => row.student_id))];
  const students = studentIds.length
    ? ((await supabase.from("academy_students").select("id, student_number, first_name, last_name, external, phone, email, branch_id").in("id", studentIds)).data ?? [])
    : [];
  const sessionIds = new Set((sessions.data ?? []).map((row) => row.id));
  return {
    klass,
    course: course.data ?? null,
    assigned: assigned.data ?? [],
    instructors: instructors.data ?? [],
    enrolments: enrolmentRows,
    students,
    studentName: new Map(students.map((row) => [row.id, fullName(row)])),
    sessions: sessions.data ?? [],
    attendance: (attendance.data ?? []).filter((row) => sessionIds.has(row.session_id)),
    assessments: assessments.data ?? [],
    submissions: (submissions.data ?? []).filter((row) => enrolmentIds.has(row.enrolment_id)),
    announcements: announcements.data ?? [],
    report: ((report.data as unknown as { students: (CourseResult & { enrolment_id: string; student_id: string; status: string })[]; sessions_held: number; to_grade: number } | null) ?? null),
  };
}

/** One student's file: enrolments, programmes, fees and payments, certificates. */
export async function loadStudent(access: MembersAccess, studentId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: student } = await supabase.from("academy_students").select("*").eq("id", studentId).maybeSingle();
  if (!student) return null;
  const [base, enrolments, programmeEnrolments, classes, charges, payments, balance, certificates] = await Promise.all([
    catalogue(supabase, organizationId),
    supabase.from("academy_enrolments").select("id, class_id, course_id, status, enrolled_on, completed_on, final_score, final_grade, programme_enrolment_id, override_note").eq("student_id", studentId).order("created_at", { ascending: false }),
    supabase.from("academy_programme_enrolments").select("id, programme_id, status, enrolled_on, completed_on").eq("student_id", studentId),
    supabase.from("academy_classes").select("id, course_id, branch_id, title, status, starts_on").eq("organization_id", organizationId).in("status", ["planned", "open", "running"]).order("title"),
    supabase.from("academy_charges").select("id, kind, label, amount, currency, sponsor, reason, status, by_name, created_at").eq("student_id", studentId).order("created_at", { ascending: false }),
    supabase.from("academy_payments").select("id, receipt_number, amount, currency, received_on, method, reference, fin_status, received_by_name").eq("student_id", studentId).order("received_on", { ascending: false }),
    access.can("academy.finance") ? supabase.rpc("academy_balance", { p_student: studentId }) : Promise.resolve({ data: null }),
    supabase.from("academy_certificates").select("id, number, kind, title, issued_on, status, status_reason").eq("student_id", studentId).order("issued_on", { ascending: false }),
  ]);
  const allClasses = classes.data ?? [];
  const enrolledClassIds = new Set((enrolments.data ?? []).map((row) => row.class_id));
  const missing = [...enrolledClassIds].filter((id) => !allClasses.some((row) => row.id === id));
  const pastClasses = missing.length ? ((await supabase.from("academy_classes").select("id, course_id, branch_id, title, status, starts_on").in("id", missing)).data ?? []) : [];
  return {
    ...base,
    student,
    enrolments: enrolments.data ?? [],
    programmeEnrolments: programmeEnrolments.data ?? [],
    classes: [...allClasses, ...pastClasses],
    openClasses: allClasses,
    charges: charges.data ?? [],
    payments: payments.data ?? [],
    balance: (balance.data ?? null) as unknown as Balance | null,
    certificates: certificates.data ?? [],
  };
}

/** The signed-in person's Academy: as a student and as an instructor. */
export async function loadMyAcademy(access: MembersAccess) {
  if (!access.supabase || !access.organizationId || !access.userId) return null;
  const { supabase, organizationId } = access;
  const [base, students, instructors] = await Promise.all([
    catalogue(supabase, organizationId),
    supabase.from("academy_students").select("id, student_number, first_name, last_name, external, status, person_id, profile_id").eq("organization_id", organizationId),
    supabase.from("academy_instructors").select("id, first_name, last_name, kind, status, profile_id, person_id").eq("organization_id", organizationId),
  ]);
  // Row-level security returns staff more than their own records: keep the signed-in person's.
  const { data: person } = await supabase.from("persons").select("id").eq("organization_id", organizationId).eq("profile_id", access.userId).maybeSingle();
  const mine = (students.data ?? []).find((row) => row.profile_id === access.userId || (person && row.person_id === person.id)) ?? null;
  const teacher = (instructors.data ?? []).find((row) => row.profile_id === access.userId || (person && row.person_id === person.id)) ?? null;
  const [enrolments, programmeEnrolments, certificates, payments, charges, balance, openClasses, announcements, taught] = await Promise.all([
    mine ? supabase.from("academy_enrolments").select("id, class_id, course_id, status, enrolled_on, completed_on, final_score, final_grade").eq("student_id", mine.id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    mine ? supabase.from("academy_programme_enrolments").select("id, programme_id, status, completed_on").eq("student_id", mine.id) : Promise.resolve({ data: [] }),
    mine ? supabase.from("academy_certificates").select("id, number, kind, title, issued_on, status").eq("student_id", mine.id).order("issued_on", { ascending: false }) : Promise.resolve({ data: [] }),
    mine ? supabase.from("academy_payments").select("id, receipt_number, amount, currency, received_on, method, fin_status").eq("student_id", mine.id).order("received_on", { ascending: false }) : Promise.resolve({ data: [] }),
    mine ? supabase.from("academy_charges").select("id, kind, label, amount, currency, status").eq("student_id", mine.id).eq("status", "active") : Promise.resolve({ data: [] }),
    mine ? supabase.rpc("academy_balance", { p_student: mine.id }) : Promise.resolve({ data: null }),
    supabase.from("academy_classes").select("id, course_id, branch_id, title, pace, delivery, starts_on, ends_on, place, self_enrol, status").eq("organization_id", organizationId).eq("self_enrol", true).in("status", ["open", "running"]),
    supabase.from("academy_announcements").select("id, class_id, title, body, by_name, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(20),
    teacher && teacher.status === "approved" ? supabase.from("academy_class_instructors").select("class_id, role, can_grade").eq("instructor_id", teacher.id) : Promise.resolve({ data: [] }),
  ]);
  const classIds = [...new Set([...(enrolments.data ?? []).map((row) => row.class_id), ...(taught.data ?? []).map((row) => row.class_id)])];
  const classes = classIds.length ? ((await supabase.from("academy_classes").select("id, course_id, branch_id, title, pace, delivery, starts_on, ends_on, place, meeting_url, status").in("id", classIds)).data ?? []) : [];
  const myCourseIds = [...new Set((enrolments.data ?? []).filter((row) => ["enrolled", "completed", "failed"].includes(row.status)).map((row) => row.course_id))];
  const [lessons, progress] = myCourseIds.length
    ? await Promise.all([
        supabase.from("academy_lessons").select("id, course_id").in("course_id", myCourseIds).eq("published", true).limit(2000),
        supabase.from("academy_lesson_progress").select("enrolment_id, lesson_id").in("enrolment_id", (enrolments.data ?? []).map((row) => row.id)).limit(5000),
      ])
    : [{ data: [] }, { data: [] }];
  return {
    ...base,
    student: mine,
    lessons: lessons.data ?? [],
    progress: progress.data ?? [],
    instructor: teacher,
    enrolments: enrolments.data ?? [],
    programmeEnrolments: programmeEnrolments.data ?? [],
    certificates: certificates.data ?? [],
    payments: payments.data ?? [],
    charges: charges.data ?? [],
    balance: (balance.data ?? null) as unknown as Balance | null,
    openClasses: openClasses.data ?? [],
    announcements: announcements.data ?? [],
    taught: taught.data ?? [],
    classes,
    hasMemberRecord: Boolean(person),
  };
}

/** The signed-in person's own student record, for the links that lead to the student space. */
export async function isStudentHere(access: MembersAccess): Promise<boolean> {
  if (!access.supabase || !access.organizationId || !access.userId) return false;
  const { data } = await access.supabase.from("academy_students").select("id").eq("organization_id", access.organizationId).eq("profile_id", access.userId).neq("status", "withdrawn").limit(1).maybeSingle();
  return Boolean(data);
}

/** A student inside one of their courses: content, sessions, assessments, own results. */
export async function loadLearning(access: MembersAccess, enrolmentId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase } = access;
  const { data: enrolment } = await supabase.from("academy_enrolments").select("id, student_id, class_id, course_id, status, final_score, final_grade, completed_on").eq("id", enrolmentId).maybeSingle();
  if (!enrolment) return null;
  const [klass, course, modules, lessons, resources, progress, sessions, attendance, assessments, submissions, result, announcements, assigned] = await Promise.all([
    supabase.from("academy_classes").select("id, title, pace, delivery, place, meeting_url, starts_on, ends_on, status").eq("id", enrolment.class_id).maybeSingle(),
    supabase.from("academy_courses").select("id, code, title, description, objectives, duration_hours").eq("id", enrolment.course_id).maybeSingle(),
    supabase.from("academy_modules").select("id, title, sort_order").eq("course_id", enrolment.course_id).order("sort_order"),
    supabase.from("academy_lessons").select("id, module_id, title, kind, body, video_url, duration_minutes, sort_order").eq("course_id", enrolment.course_id).eq("published", true).order("sort_order"),
    supabase.from("academy_resources").select("id, lesson_id, title, kind").eq("course_id", enrolment.course_id),
    supabase.from("academy_lesson_progress").select("lesson_id, completed_at").eq("enrolment_id", enrolmentId),
    supabase.from("academy_sessions").select("id, kind, topic, starts_at, ends_at, place, meeting_url, recording_url, status").eq("class_id", enrolment.class_id).order("starts_at"),
    supabase.from("academy_attendance").select("session_id, status").eq("enrolment_id", enrolmentId),
    supabase.from("academy_assessments").select("id, module_id, kind, title, instructions, max_score, weight, max_attempts, time_limit_minutes, file_allowed, required").eq("course_id", enrolment.course_id).eq("published", true).order("created_at"),
    supabase.from("academy_submissions").select("id, assessment_id, attempt, status, submitted_at, score, feedback, deadline_at").eq("enrolment_id", enrolmentId).order("attempt"),
    supabase.rpc("academy_course_result", { p_enrolment: enrolmentId }),
    supabase.from("academy_announcements").select("id, title, body, by_name, created_at").eq("class_id", enrolment.class_id).order("created_at", { ascending: false }),
    supabase.from("academy_class_instructors").select("instructor_id, role").eq("class_id", enrolment.class_id),
  ]);
  const instructorIds = (assigned.data ?? []).map((row) => row.instructor_id);
  const instructors = instructorIds.length ? ((await supabase.from("academy_instructors").select("id, first_name, last_name").in("id", instructorIds)).data ?? []) : [];
  const moduleOrder = new Map((modules.data ?? []).map((row, index) => [row.id, index]));
  return {
    enrolment,
    klass: klass.data ?? null,
    course: course.data ?? null,
    modules: modules.data ?? [],
    lessons: (lessons.data ?? []).slice().sort((a, b) => (moduleOrder.get(a.module_id) ?? 0) - (moduleOrder.get(b.module_id) ?? 0) || a.sort_order - b.sort_order),
    resources: resources.data ?? [],
    done: new Set((progress.data ?? []).map((row) => row.lesson_id)),
    sessions: sessions.data ?? [],
    attendance: new Map((attendance.data ?? []).map((row) => [row.session_id, row.status])),
    assessments: assessments.data ?? [],
    submissions: submissions.data ?? [],
    result: (result.data ?? null) as unknown as CourseResult | null,
    announcements: announcements.data ?? [],
    instructors: instructors.map(fullName),
  };
}
