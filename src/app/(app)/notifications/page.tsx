import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import clsx from "clsx";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Notifications" };

async function markAllRead() {
  "use server";
  const user = await getCurrentUser();
  const supabase = await createClient();
  await supabase.from("notifications").update({ is_read: true }).eq("user_id", user.id).eq("is_read", false);
  revalidatePath("/", "layout");
}

export default async function NotificationsPage() {
  await getCurrentUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, title, body, link, is_read, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const items = data ?? [];

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          items.some((n) => !n.is_read) && (
            <form action={markAllRead}>
              <Button variant="secondary" size="sm">
                Mark all as read
              </Button>
            </form>
          )
        }
      />
      {items.length === 0 ? (
        <EmptyState title="No notifications yet" />
      ) : (
        <ul className="card divide-y divide-line">
          {items.map((n) => (
            <li key={n.id} className={clsx("px-5 py-3", !n.is_read && "bg-info/5")}>
              <div className="flex items-start gap-2">
                {!n.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-info" />}
                <div className="min-w-0 flex-1">
                  {n.link ? (
                    <Link href={n.link} className="text-[13px] font-semibold text-primary hover:underline">
                      {n.title}
                    </Link>
                  ) : (
                    <div className="text-[13px] font-semibold text-ink">{n.title}</div>
                  )}
                  {n.body && <div className="text-[13px] text-subtle">{n.body}</div>}
                </div>
                <span className="shrink-0 text-[11px] text-subtle">{formatDateTime(n.created_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
