import { WeeklyMockReminder } from "@/components/student/weekly-mock-reminder";
import { AutomaticPhoneReminders } from "@/components/student/phone-reminders";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <WeeklyMockReminder><AutomaticPhoneReminders />{children}</WeeklyMockReminder>;
}
