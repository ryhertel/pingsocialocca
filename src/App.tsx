import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { useLayoutEffect, useRef } from "react";
import Landing from "./pages/Landing";
import Index from "./pages/Index";
import Connectors from "./pages/Connectors";
import Docs from "./pages/Docs";
import NotFound from "./pages/NotFound";
import { PrivacyLockGate } from "./components/ping/PrivacyLockCard";
import { usePrivacyLock } from "./hooks/usePrivacyLock";
import { ScrollManager } from "./components/ScrollManager";
import { BrandLine } from "@/components/BrandLine";

const queryClient = new QueryClient();

function PingRoutes() {
  const { pathname } = useLocation();
  const view = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!document.getElementById("root")?.inert) {
      view.current?.classList.add("ping-route-enter");
    }
  }, [pathname]);

  return (
    <div key={pathname} ref={view}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<Index />} />
        <Route path="/connectors" element={<PrivacyLockGate><Connectors /></PrivacyLockGate>} />
        <Route path="/docs" element={<Docs />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </div>
  );
}

const App = () => {
  // Here rather than in a page, so the inactivity timer runs wherever the visitor is.
  usePrivacyLock();
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ScrollManager />
          <PingRoutes />
          <BrandLine />
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
