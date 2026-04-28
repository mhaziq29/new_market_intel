import { Link } from "wouter";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background relative overflow-hidden text-foreground">
      {/* Background */}
      <div 
        className="absolute inset-0 pointer-events-none opacity-20 mix-blend-screen"
        style={{
          backgroundImage: `url(${import.meta.env.BASE_URL}images/dark-finance-bg.png)`,
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      />
      
      <div className="absolute inset-0 bg-gradient-to-t from-background to-transparent" />
      
      <div className="relative z-10 glass-panel p-10 max-w-md w-full rounded-3xl border border-white/5 shadow-2xl flex flex-col items-center text-center">
        <div className="w-16 h-16 bg-destructive/10 rounded-2xl flex items-center justify-center mb-6 border border-destructive/20 shadow-inner">
          <AlertCircle className="w-8 h-8 text-destructive" />
        </div>
        
        <h1 className="text-4xl font-bold mb-2 tracking-tight">404</h1>
        <h2 className="text-xl font-medium text-foreground/80 mb-4">Signal Lost</h2>
        
        <p className="text-muted-foreground mb-8">
          The analysis page or conversation you're looking for doesn't exist or has been removed from the database.
        </p>
        
        <Link href="/" className="w-full">
          <Button variant="premium" className="w-full group">
            <ArrowLeft className="w-4 h-4 mr-2 group-hover:-translate-x-1 transition-transform" />
            Return to Dashboard
          </Button>
        </Link>
      </div>
    </div>
  );
}
