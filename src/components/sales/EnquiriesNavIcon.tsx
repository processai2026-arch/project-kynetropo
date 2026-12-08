import { forwardRef } from "react";
import { Inbox, type LucideProps } from "lucide-react";
import { useNewEnquiryCount } from "@/hooks/useNewEnquiryCount";

/**
 * The Enquiries navigation icon: an inbox carrying the new-enquiry count.
 * Shaped like a lucide icon so it drops into the navigation list unchanged;
 * the size classes the caller passes land on the svg.
 */
export const EnquiriesNavIcon = forwardRef<SVGSVGElement, LucideProps>(function EnquiriesNavIcon(props, ref) {
  const count = useNewEnquiryCount();
  return (
    <span className="relative inline-flex shrink-0">
      <Inbox ref={ref} {...props} />
      {count > 0 && (
        <span
          className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white"
          aria-label={`${count} new`}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </span>
  );
});
