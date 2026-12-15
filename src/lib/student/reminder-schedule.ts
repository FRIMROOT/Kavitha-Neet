const routine = ["quiz", "practice", "fullTest", "revision"] as const;

export function reminderSlot(hour: number, minute: number) {
  if (hour < 8 || hour > 22 || (minute !== 0 && minute !== 30) || (hour === 22 && minute !== 0)) return null;
  if (hour === 20 && minute === 0) return "evening";
  return routine[((hour - 8) * 2 + minute / 30) % routine.length];
}

type ReminderState = {
  hour: number; minute: number; opened: boolean; quizDone: boolean; practiceDone: boolean;
  weekdayMockDue: boolean; sundayMockDue: boolean; carryover: number; mockRunning: boolean; revisionDue: boolean;
};

export function studyReminder(s: ReminderState) {
  if (s.mockRunning) return null;
  const exam = { title: "Full NEET mock reminder", body: "A required mock is still due.", path: "/student/exams" };
  switch (reminderSlot(s.hour, s.minute)) {
    case "quiz":
      return s.quizDone ? null : { title: "Daily Quiz", body: "Take a few minutes to complete today's quiz.", path: "/student/quizzes" };
    case "practice":
      return s.practiceDone ? null : { title: "Time to practise", body: "Try a short set of NEET questions.", path: "/student/practice" };
    case "fullTest":
      return s.sundayMockDue || s.weekdayMockDue || s.carryover > 0 ? exam : null;
    case "revision":
      return s.revisionDue ? { title: "Revision is due", body: "Review a topic or revisit a mistake.", path: "/student/revision" } : null;
    case "evening": {
      const messages = [s.sundayMockDue && "Your mandatory Sunday mock is due.",
        s.carryover > 0 && `${s.carryover} ${s.carryover === 1 ? "mock is" : "mocks are"} still due from earlier weeks.`,
        !s.opened && "Open Kavitha NEET for today's study."].filter(Boolean);
      return messages.length ? { title: "Kavitha NEET · 8 PM alert", body: messages.join(" "), path: s.sundayMockDue || s.carryover > 0 ? exam.path : "/student/dashboard" } : null;
    }
    default:
      return null;
  }
}
