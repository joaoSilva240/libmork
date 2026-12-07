import { MasterSidebar } from "@/components/master/MasterSidebar";

export default function MasterLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row h-screen bg-dominant-deep text-secondary-pure overflow-hidden transition-colors duration-200">
      <MasterSidebar />
      <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
        <main data-motion-route className="flex-1 min-h-0 p-3 flex flex-col overflow-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
