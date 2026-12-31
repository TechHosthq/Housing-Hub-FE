"use client";

import { User, MessageCircle, Settings, ShieldCheck, Receipt, Landmark } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUserRole } from "@/context/UserRoleContext";
import { usePayment } from "@/hooks/usePayment";

export default function AccountSidebar() {
    const pathname = usePathname();
    const { isOwner } = useUserRole();

    // Payments is shown to an owner, who can be charged today, and to anyone who
    // has actually paid something — so a renter who paid once can still find the
    // receipt, without every renter carrying a section that is permanently empty.
    // The query key is shared with the payments page, so this costs one request.
    const { useMyPayments } = usePayment();
    const { data: paymentsResponse } = useMyPayments();
    const hasPayments = (paymentsResponse?.data?.length ?? 0) > 0;

    // Shown to everyone now. It used to be owner-only, on the grounds that a renter
    // has no business to verify and no listing to attach a title to — true, but it
    // also carries the affordability check, which only renters do. Leaving it hidden
    // meant the one page a renter needed was the one page they could not reach.
    const menuItems = [
        { label: "Profile Info", icon: User, href: "/profile" },
        { label: "Verification", icon: ShieldCheck, href: "/verification" },
        ...(isOwner || hasPayments ? [{ label: "Payments", icon: Receipt, href: "/payments" }] : []),
        // Owners only: a renter has no property to be paid for. Always shown to
        // them rather than gated on having set one — an owner who has not is
        // exactly the one who needs to find this.
        ...(isOwner ? [{ label: "Get Paid", icon: Landmark, href: "/payout" }] : []),
        { label: "Message", icon: MessageCircle, href: "/messages" },
        { label: "Settings", icon: Settings, href: "/settings" }
    ];

    return (
        <div className="w-[280px] bg-white dark:bg-gray-900 rounded-[22px] border border-[#F2F2F2] dark:border-gray-800 p-6 h-fit h-fit shadow-sm">
            <div className="flex flex-col gap-2">
                {menuItems.map((item) => {
                    // Exact match except verification, which has child routes
                    // (/verification/{caseId}) that should keep the section lit.
                    const isActive = item.href === "/verification"
                        ? pathname.startsWith(item.href)
                        : pathname === item.href;
                    return (
                        <Link
                            key={item.label}
                            href={item.href}
                            className={`flex items-center gap-4 px-6 py-4 rounded-full transition-all group ${isActive
                                ? "bg-primary-dark text-white shadow-md"
                                : "text-[#666666] dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50 hover:text-primary-dark"
                                }`}
                        >
                            <item.icon size={20} className={isActive ? "text-white" : "text-gray-400 dark:text-gray-500 group-hover:text-primary-dark"} />
                            <span className="text-[14px] font-bold">
                                {item.label}
                            </span>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
