import React, { useState, useEffect, forwardRef, useImperativeHandle } from "react";
import { 
  Settings, 
  Plus, 
  Minus,
  History,
  LayoutGrid,
  ChevronUp,
  Share2,
  AlertCircle,
  Calculator
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle, 
  AlertDialogTrigger 
} from "@/components/ui/alert-dialog";
import GradingPeriod from "./GradingPeriod";
import CourseSelector from "./CourseSelector";
import CalculationPreview from "./CalculationPreview";
import { 
  calculateTotalPeriodGrade, 
  calculateFinalGrade, 
  calculateGPE, 
  getGradeColor,
  naturalRound
} from "@/utils/calculationUtils";
import { 
  CourseData, 
  loadCourses, 
  saveCourse, 
  saveCourses,
  getActiveCourseId, 
  setActiveCourseId,
  createDefaultCourse,
  createCourseFromTemplate
} from "@/utils/storage";
import { generateImageTranscript } from "@/utils/imageExport";
import { GradingComponent, GRADING_TEMPLATES } from "@/utils/gradingSystems";

const ModernGradeCalculator = forwardRef<{ scrollToSettings: () => void }, {}>((props, ref) => {
  const [courses, setCourses] = useState<CourseData[]>([]);
  const [activeCourseId, setActiveCourseIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [periodTab, setPeriodTab] = useState("midterm");
  const [showCalculations, setShowCalculations] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);

  useImperativeHandle(ref, () => ({
    scrollToSettings: () => {
      setConfigOpen(true);
    }
  }));

  const activeCourse = courses.find(c => c.id === activeCourseId);
  const activeTemplate = GRADING_TEMPLATES.find(t => t.id === activeCourse?.templateId) || GRADING_TEMPLATES[0];

  useEffect(() => {
    const init = async () => {
      const savedCourses = loadCourses();
      const savedActiveId = getActiveCourseId();
      
      let updatedCourses = [...savedCourses];
      let needsSaving = false;

      // 1. Ensure all core templates are represented
      GRADING_TEMPLATES.forEach(template => {
        const hasCore = updatedCourses.some(c => c.templateId === template.id);
        if (!hasCore) {
           // Add fresh core subject
           const newCourse: CourseData = {
              id: crypto.randomUUID(),
              name: template.name,
              templateId: template.id,
              passingGrade: template.passingGrade,
              midtermComponents: JSON.parse(JSON.stringify(template.defaultComponents)),
              finalsComponents: JSON.parse(JSON.stringify(template.defaultComponents)),
              settings: {
                midtermWeight: template.periodRatios.midterm,
                finalsWeight: template.periodRatios.finals,
                targetGrade: 75
              },
              lastModified: new Date().toISOString()
           };
           updatedCourses.push(newCourse);
           needsSaving = true;
        }
      });

      // 2. Sync core subjects: Ensure names and thresholds match templates exactly for core IDs
      updatedCourses = updatedCourses.map(c => {
         const template = GRADING_TEMPLATES.find(t => t.id === c.templateId);
         if (template) {
            if (c.name !== template.name || c.passingGrade !== template.passingGrade) {
               needsSaving = true;
               return { ...c, name: template.name, passingGrade: template.passingGrade };
            }
         }
         return c;
      });

      // 3. Cleanup: Remove subjects whose templates are no longer in GRADING_TEMPLATES
      const finalCourses = updatedCourses.filter(c => {
         const isStillCore = GRADING_TEMPLATES.some(t => t.id === c.templateId);
         const isCustom = !c.templateId; // Allow user-created subjects
         return isStillCore || isCustom;
      });

      if (finalCourses.length !== updatedCourses.length) needsSaving = true;

      if (needsSaving || savedCourses.length === 0) {
        setCourses(finalCourses);
        saveCourses(finalCourses);
        const validActiveId = savedActiveId && finalCourses.find(c => c.id === savedActiveId) 
          ? savedActiveId 
          : (finalCourses[0]?.id || null);
        
        if (validActiveId) {
          setActiveCourseIdState(validActiveId);
          setActiveCourseId(validActiveId);
        }
      } else {
        setCourses(finalCourses);
        setActiveCourseIdState(savedActiveId || (finalCourses[0]?.id || null));
      }
      
      setIsLoading(false);
    };
    init();
  }, []);

  if (isLoading || !activeCourse) return <div className="p-8 text-center animate-pulse text-primary font-black uppercase tracking-widest">Initializing Pink Grade Engine... 🌸</div>;

  const midtermGrade = calculateTotalPeriodGrade(activeCourse.midtermComponents);
  const finalsGrade = calculateTotalPeriodGrade(activeCourse.finalsComponents);

  const passingGrade = activeCourse.passingGrade ?? activeTemplate.passingGrade;
  const finalGrade = calculateFinalGrade(
    midtermGrade, 
    finalsGrade, 
    activeCourse.settings.midtermWeight, 
    activeCourse.settings.finalsWeight
  );
  const gpe = calculateGPE(finalGrade, passingGrade);
  const gradeColor = getGradeColor(finalGrade, passingGrade);

  // Weight validation
  const midtermWeightTotal = activeCourse.midtermComponents.reduce((s, c) => s + c.weight, 0);
  const finalsWeightTotal = activeCourse.finalsComponents.reduce((s, c) => s + c.weight, 0);
  const isMidtermWeightValid = Math.abs(midtermWeightTotal - 1) < 0.001;
  const isFinalsWeightValid = Math.abs(finalsWeightTotal - 1) < 0.001;

  const updateCourse = (updatedCourse: CourseData) => {
    const updatedCourses = courses.map(c => c.id === updatedCourse.id ? updatedCourse : c);
    setCourses(updatedCourses);
    saveCourse(updatedCourse);
  };

  const handleComponentChange = (period: 'midterm' | 'finals', componentId: string, updates: Partial<GradingComponent>) => {
    const updatedCourse = JSON.parse(JSON.stringify(activeCourse));
    const components = period === 'midterm' ? updatedCourse.midtermComponents : updatedCourse.finalsComponents;
    const index = components.findIndex((c: GradingComponent) => c.id === componentId);
    if (index !== -1) {
      components[index] = { ...components[index], ...updates };
      updateCourse(updatedCourse);
    }
  };

  const handleSubScoreChange = (period: 'midterm' | 'finals', componentId: string, index: number, value: number | null, isMax: boolean = false) => {
    const updatedCourse = JSON.parse(JSON.stringify(activeCourse));
    const components = period === 'midterm' ? updatedCourse.midtermComponents : updatedCourse.finalsComponents;
    const compIndex = components.findIndex((c: GradingComponent) => c.id === componentId);
    if (compIndex !== -1) {
      const comp = components[compIndex];
      if (comp.isAverage && comp.subScores && comp.subMaxScores) {
        if (isMax) {
          comp.subMaxScores[index] = value;
        } else {
          comp.subScores[index] = value;
        }
        updateCourse(updatedCourse);
      }
    }
  };

  const handleAddSubScore = (period: 'midterm' | 'finals', componentId: string) => {
    const updatedCourse = JSON.parse(JSON.stringify(activeCourse));
    const components = period === 'midterm' ? updatedCourse.midtermComponents : updatedCourse.finalsComponents;
    const compIndex = components.findIndex((c: GradingComponent) => c.id === componentId);
    if (compIndex !== -1) {
      const comp = components[compIndex];
      if (comp.isAverage && comp.subScores && comp.subMaxScores) {
        comp.subScores.push(null);
        comp.subMaxScores.push(100);
        updateCourse(updatedCourse);
      }
    }
  };

  const handleRemoveSubScore = (period: 'midterm' | 'finals', componentId: string, index: number) => {
    const updatedCourse = JSON.parse(JSON.stringify(activeCourse));
    const components = period === 'midterm' ? updatedCourse.midtermComponents : updatedCourse.finalsComponents;
    const compIndex = components.findIndex((c: GradingComponent) => c.id === componentId);
    if (compIndex !== -1) {
      const comp = components[compIndex];
      if (comp.isAverage && comp.subScores && comp.subMaxScores && comp.subScores.length > 1) {
        comp.subScores.splice(index, 1);
        comp.subMaxScores.splice(index, 1);
        updateCourse(updatedCourse);
      }
    }
  };

  const handleWeightChange = (weightType: string, value: number) => {
    const newWeight = value / 100;
    const updatedCourse = JSON.parse(JSON.stringify(activeCourse));
    
    if (weightType === 'midtermWeight') {
      updatedCourse.settings.midtermWeight = newWeight;
      updatedCourse.settings.finalsWeight = Number((1 - newWeight).toFixed(2));
    } else if (weightType === 'finalsWeight') {
      updatedCourse.settings.finalsWeight = newWeight;
      updatedCourse.settings.midtermWeight = Number((1 - newWeight).toFixed(2));
    }
    updateCourse(updatedCourse);
  };

  const handleSaveImage = async () => {
    setIsExporting(true);
    try {
      await generateImageTranscript(activeCourse);
    } catch (e) {
      console.error(e);
    } finally {
      setIsExporting(false);
    }
  };

  const handleHardReset = () => {
    const initialCourses = GRADING_TEMPLATES.map(t => {
      const course: CourseData = {
        id: crypto.randomUUID(),
        name: t.name,
        templateId: t.id,
        passingGrade: t.passingGrade,
        midtermComponents: JSON.parse(JSON.stringify(t.defaultComponents)),
        finalsComponents: JSON.parse(JSON.stringify(t.defaultComponents)),
        settings: {
          midtermWeight: t.periodRatios.midterm,
          finalsWeight: t.periodRatios.finals,
          targetGrade: 75
        },
        lastModified: new Date().toISOString()
      };
      return course;
    });
    
    setCourses(initialCourses);
    setActiveCourseIdState(initialCourses[0].id);
    setActiveCourseId(initialCourses[0].id);
    
    localStorage.removeItem('grade-calculator-courses'); 
    initialCourses.forEach(saveCourse);
    
    setConfigOpen(false);
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background selection:bg-primary/20">
      {/* Dynamic Header */}
      <header className="w-full bg-background/40 backdrop-blur-2xl border-b border-primary/5 p-4 shrink-0 shadow-[0_1px_3px_rgba(0,0,0,0.05)] z-50">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 lg:gap-10">
            <div className="flex flex-col items-start">
              <span className="text-[9px] font-black text-primary/60 uppercase tracking-[0.25em] mb-0.5">Performance Index</span>
              <div className="flex items-baseline gap-1.5">
                <span className={`text-5xl font-black ${gradeColor} tabular-nums tracking-tighter lg:text-7xl transition-all duration-500`}>
                  {naturalRound(finalGrade)}
                </span>
                <span className="text-sm font-bold opacity-30">%</span>
              </div>
            </div>
            
            <div className="hidden sm:flex flex-col border-l border-primary/10 pl-6 lg:pl-10 h-12 justify-center">
              <span className="text-[9px] font-black text-muted-foreground/50 uppercase tracking-[0.2em] mb-0.5">GPE Scale</span>
              <span className={`text-2xl font-black ${gradeColor} tabular-nums tracking-tighter lg:text-4xl`}>{gpe}</span>
            </div>
          </div>
          
          <div className="hidden md:flex flex-col items-center gap-3 px-8 flex-1 max-w-sm">
             <div className="flex items-center justify-between w-full px-2">
               <div className="flex flex-col items-center">
                 <span className="text-[8px] font-black uppercase text-muted-foreground/60 tracking-widest">Midterm</span>
                 <span className={`font-mono text-lg font-bold ${midtermGrade < passingGrade ? 'text-destructive' : 'text-foreground'}`}>{midtermGrade.toFixed(1)}%</span>
               </div>
               <div className="flex flex-col items-center">
                 <span className="text-[8px] font-black uppercase text-muted-foreground/60 tracking-widest">Finals</span>
                 <span className={`font-mono text-lg font-bold ${finalsGrade < passingGrade ? 'text-destructive' : 'text-foreground'}`}>{finalsGrade.toFixed(1)}%</span>
               </div>
             </div>
             <div className="w-full space-y-1.5">
               <Progress value={finalGrade} className="h-1.5 bg-primary/5 ring-1 ring-primary/5" />
               <div className="flex justify-between text-[7px] font-black uppercase opacity-30 tracking-tighter">
                  <span>Regression</span>
                  <span>Threshold: {passingGrade}%</span>
                  <span>Peak</span>
               </div>
             </div>
          </div>

          <div className="flex items-center gap-2">
             <TooltipProvider>
                <Tooltip>
                   <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon" onClick={handleSaveImage} disabled={isExporting} className="rounded-2xl w-11 h-11 hover:bg-primary/5 active:scale-90 transition-all group">
                        <Share2 className={`w-5 h-5 text-primary/70 group-hover:text-primary ${isExporting ? 'animate-pulse' : ''}`} />
                      </Button>
                   </TooltipTrigger>
                   <TooltipContent className="bg-primary text-primary-foreground font-black text-[10px] rounded-xl px-4 py-2 border-none shadow-xl">GENERATE TRANSCRIPT ✨</TooltipContent>
                </Tooltip>
             </TooltipProvider>

             <Button variant="ghost" size="icon" onClick={() => setConfigOpen(true)} className="rounded-2xl w-11 h-11 hover:bg-primary/5 active:scale-90 transition-all group">
                <Settings className="w-5 h-5 text-primary/70 group-hover:text-primary" />
             </Button>
          </div>
        </div>
      </header>

      {/* Registry Navigation */}
      <div className="w-full bg-muted/[0.15] border-b border-primary/[0.03] px-4 py-3 shrink-0">
        <div className="max-w-6xl mx-auto">
          <ScrollArea className="w-full" orientation="horizontal">
            <div className="flex items-center gap-2.5 pb-2">
              {courses.map(course => (
                <Button
                  key={course.id}
                  variant={activeCourseId === course.id ? "default" : "ghost"}
                  size="sm"
                  onClick={() => { setActiveCourseIdState(course.id); setActiveCourseId(course.id); }}
                  className={`rounded-xl px-7 h-11 text-[10px] font-black uppercase tracking-widest transition-all duration-300 ${activeCourseId === course.id ? 'shadow-[0_8px_20px_rgba(var(--primary),0.25)] scale-105 ring-2 ring-primary/10' : 'text-muted-foreground/50 hover:bg-primary/5 hover:text-primary/70'}`}
                >
                  {course.name}
                </Button>
              ))}
              <Button 
                variant="outline" 
                size="icon" 
                onClick={() => setConfigOpen(true)}
                className="rounded-xl w-11 h-11 border-primary/10 bg-background/40 hover:bg-primary/5 shrink-0 transition-transform active:scale-90"
              >
                <Plus className="w-4 h-4 text-primary/60" />
              </Button>
            </div>
          </ScrollArea>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <main className="p-4 lg:p-14 lg:pt-10 pb-40">
          <div className="max-w-6xl mx-auto space-y-10 lg:space-y-14">
            {/* Contextual Alerts */}
            <div className="grid grid-cols-1 gap-6">
              <Alert className="rounded-3xl border-primary/20 bg-primary/[0.02] border-dashed overflow-hidden relative group py-6 px-8">
                <div className="absolute top-0 right-0 p-4 opacity-[0.03] group-hover:opacity-[0.07] transition-all duration-700 pointer-events-none">
                  <Calculator className="h-32 w-32 -mr-10 -mt-10 rotate-[20deg]" />
                </div>
                <div className="flex items-start gap-4">
                  <div className="mt-1 bg-primary/10 p-2 rounded-xl">
                    <AlertCircle className="h-4 w-4 text-primary animate-pulse" />
                  </div>
                  <div className="space-y-1 relative z-10">
                    <AlertTitle className="font-black text-[11px] uppercase tracking-[0.2em] text-primary/80">Academic Disclaimer</AlertTitle>
                    <AlertDescription className="text-[11px] font-medium opacity-60 leading-relaxed max-w-3xl">
                      This computation engine is a predictive tool. Actual grade points may vary based on specific curving algorithms, rounding policies, and discrete professor adjustments.
                    </AlertDescription>
                  </div>
                </div>
              </Alert>

              {(!isMidtermWeightValid || !isFinalsWeightValid) && (
                <Alert variant="destructive" className="rounded-3xl border-destructive/20 bg-destructive/[0.03] py-6 px-8 animate-in fade-in slide-in-from-top-4">
                  <div className="flex items-start gap-4">
                    <div className="mt-1 bg-destructive/10 p-2 rounded-xl">
                      <AlertCircle className="h-4 w-4 text-destructive" />
                    </div>
                    <div className="space-y-1">
                      <AlertTitle className="font-black text-[11px] uppercase tracking-[0.2em] text-destructive">Imbalanced Component Weights</AlertTitle>
                      <AlertDescription className="text-[11px] font-medium opacity-70">
                        {!isMidtermWeightValid && `Midterm summation: ${(midtermWeightTotal * 100).toFixed(0)}%. `}
                        {!isFinalsWeightValid && `Finals summation: ${(finalsWeightTotal * 100).toFixed(0)}%. `}
                        Total weights must equal 100% for accurate indexing.
                      </AlertDescription>
                    </div>
                  </div>
                </Alert>
              )}
            </div>

            <Tabs value={periodTab} onValueChange={setPeriodTab} className="w-full">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-12">
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-8 bg-primary/40 rounded-full" />
                    <h1 className="text-3xl lg:text-5xl font-black tracking-tight text-foreground/90">{activeCourse.name}</h1>
                  </div>
                  <p className="text-[10px] font-bold text-muted-foreground/40 uppercase tracking-[0.3em] ml-5">Active Calculation Environment</p>
                </div>

                <TabsList className="grid grid-cols-2 bg-muted/40 p-1.5 rounded-2xl h-16 border border-primary/5 w-full lg:w-[400px] shadow-inner">
                  <TabsTrigger value="midterm" className="rounded-xl text-[10px] font-black uppercase tracking-[0.2em] data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-xl transition-all duration-300">Midterm Period</TabsTrigger>
                  <TabsTrigger value="finals" className="rounded-xl text-[10px] font-black uppercase tracking-[0.2em] data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-xl transition-all duration-300">Finals Period</TabsTrigger>
                </TabsList>
              </div>
              
              <div className="lg:grid lg:grid-cols-[1fr_420px] lg:gap-20">
                <div className="space-y-16">
                  <TabsContent value="midterm" className="m-0 focus-visible:outline-none animate-in fade-in slide-in-from-left-4 duration-500">
                    <GradingPeriod 
                      periodName="Midterm" 
                      components={activeCourse.midtermComponents} 
                      periodGrade={midtermGrade}
                      passingGrade={passingGrade}
                      onComponentChange={(id, updates) => handleComponentChange('midterm', id, updates)}
                      onSubScoreChange={(id, idx, val, isMax) => handleSubScoreChange('midterm', id, idx, val, isMax)}
                      onAddSubScore={(id) => handleAddSubScore('midterm', id)}
                      onRemoveSubScore={(id, idx) => handleRemoveSubScore('midterm', id, idx)}
                      onShowCalc={() => setShowCalculations(!showCalculations)}
                    />
                  </TabsContent>
                  <TabsContent value="finals" className="m-0 focus-visible:outline-none animate-in fade-in slide-in-from-left-4 duration-500">
                    <GradingPeriod 
                      periodName="Finals" 
                      components={activeCourse.finalsComponents} 
                      periodGrade={finalsGrade}
                      passingGrade={passingGrade}
                      onComponentChange={(id, updates) => handleComponentChange('finals', id, updates)}
                      onSubScoreChange={(id, idx, val, isMax) => handleSubScoreChange('finals', id, idx, val, isMax)}
                      onAddSubScore={(id) => handleAddSubScore('finals', id)}
                      onRemoveSubScore={(id, idx) => handleRemoveSubScore('finals', id, idx)}
                      onShowCalc={() => setShowCalculations(!showCalculations)}
                    />
                  </TabsContent>
                </div>

                <div className="space-y-12 mt-16 lg:mt-0">
                  <section className="space-y-8">
                    <div className="flex items-center gap-3 px-2">
                      <div className="w-1.5 h-6 bg-primary/20 rounded-full" />
                      <h3 className="font-black text-xs uppercase tracking-[0.25em] text-muted-foreground/60">Computation Trace</h3>
                    </div>
                    
                    <Collapsible open={showCalculations} onOpenChange={setShowCalculations} className="w-full">
                      <CollapsibleContent className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500 overflow-hidden">
                        <div className="bg-primary/[0.03] border border-primary/5 rounded-[3rem] p-8 lg:p-12 relative shadow-inner">
                          <div className="flex items-center justify-between mb-10">
                            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary/70">Mathematical Proof Engine</h3>
                            <Button variant="ghost" size="icon" onClick={() => setShowCalculations(false)} className="rounded-full hover:bg-primary/5 active:scale-90"><ChevronUp className="w-4 h-4 text-primary/40" /></Button>
                          </div>
                          <CalculationPreview activeCourse={activeCourse} grades={{midterm: midtermGrade, finals: finalsGrade, finalGrade}} />
                        </div>
                      </CollapsibleContent>
                    </Collapsible>

                    {!showCalculations && (
                      <Card className="rounded-[3rem] border-primary/5 bg-muted/[0.15] p-10 flex flex-col items-center justify-center text-center space-y-6 min-h-[320px] shadow-sm hover:shadow-md transition-shadow">
                        <div className="w-16 h-16 rounded-[1.5rem] bg-primary/10 flex items-center justify-center shadow-inner group transition-all active:scale-90">
                          <Calculator className="w-7 h-7 text-primary/60 group-hover:scale-110 transition-transform" />
                        </div>
                        <div className="space-y-2">
                          <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/60">Logic Extraction Ready</h4>
                          <p className="text-[10px] font-medium text-muted-foreground/40 max-w-[240px] leading-relaxed">Unlock the LaTeX-powered calculation breakdown to verify your performance indexing.</p>
                        </div>
                        <Button 
                          variant="ghost" 
                          className="text-[10px] font-black uppercase tracking-[0.25em] text-primary/70 hover:bg-primary/5 rounded-2xl px-8 h-12 transition-all active:scale-95" 
                          onClick={() => setShowCalculations(true)}
                        >
                          Extract Proof
                        </Button>
                      </Card>
                    )}
                  </section>
                </div>
              </div>
            </Tabs>

            <AlertDialog>
              <Drawer open={configOpen} onOpenChange={setConfigOpen}>
                <DrawerContent className="rounded-t-[2.5rem] border-primary/10 h-[90vh] bg-background">
                  <DrawerHeader><DrawerTitle className="text-center font-black uppercase tracking-[0.2em] text-xs text-muted-foreground mt-2">Configuration Settings</DrawerTitle></DrawerHeader>
                  <ScrollArea className="p-8 h-full">
                    <div className="max-w-md mx-auto space-y-12 pb-20">
                      <div className="space-y-4">
                        <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground px-1">Course Selection</Label>
                        <CourseSelector courses={courses} activeCourseId={activeCourseId} onCourseSelect={(id) => { setActiveCourseIdState(id); setActiveCourseId(id); }} onCourseCreate={(c) => setCourses([...courses, c])} onCourseDelete={(id) => setCourses(courses.filter(c => c.id !== id))} onCourseUpdate={(c) => setCourses(courses.map(cur => cur.id === c.id ? c : cur))} />
                      </div>

                      <div className="space-y-4">
                        <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-primary px-1 text-center block">Target Grade %</Label>
                        <div className="bg-primary/10 p-8 rounded-[2rem] border border-primary/20 text-center space-y-6 shadow-inner">
                          <div className="text-6xl font-black text-primary tabular-nums tracking-tighter">{activeCourse.settings.targetGrade}%</div>
                          <div className="flex items-center justify-center gap-8">
                            <Button variant="outline" size="icon" className="rounded-full w-14 h-14 border-primary/20 bg-background hover:bg-primary/5 shadow-sm" onClick={() => updateCourse({...activeCourse, settings: {...activeCourse.settings, targetGrade: activeCourse.settings.targetGrade - 1}})}><Minus className="w-5 h-5 text-primary" /></Button>
                            <Button variant="outline" size="icon" className="rounded-full w-14 h-14 border-primary/20 bg-background hover:bg-primary/5 shadow-sm" onClick={() => updateCourse({...activeCourse, settings: {...activeCourse.settings, targetGrade: activeCourse.settings.targetGrade + 1}})}><Plus className="w-5 h-5 text-primary" /></Button>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground px-1">Period Balance</Label>
                        <Card className="rounded-[2rem] border-primary/10 bg-muted/30 shadow-sm">
                          <CardContent className="p-8 space-y-10">
                            <div className="space-y-6">
                              <div className="flex justify-between items-center"><span className="text-[10px] font-black uppercase tracking-widest text-primary">Midterm Contribution</span><span className="text-xs font-mono font-black">{Math.round(activeCourse.settings.midtermWeight * 100)}%</span></div>
                              <Slider value={[activeCourse.settings.midtermWeight * 100]} max={100} min={0} step={5} onValueChange={(v) => handleWeightChange('midtermWeight', v[0])} className="py-2" />
                              <div className="flex justify-between items-center"><span className="text-[10px] font-black uppercase tracking-widest text-primary">Finals Contribution</span><span className="text-xs font-mono font-black">{Math.round(activeCourse.settings.finalsWeight * 100)}%</span></div>
                              <Slider value={[activeCourse.settings.finalsWeight * 100]} max={100} min={0} step={5} onValueChange={(v) => handleWeightChange('finalsWeight', v[0])} className="py-2" />
                            </div>
                          </CardContent>
                        </Card>
                      </div>
                      
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" className="w-full h-16 rounded-2xl font-black uppercase tracking-widest text-[10px] gap-2 border-primary/10 hover:bg-destructive/10 hover:text-destructive transition-colors"><History className="w-4 h-4" /> Reset Course Logic</Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="rounded-[2rem] border-destructive/10">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="font-black text-destructive">Wipe All Data?</AlertDialogTitle>
                            <AlertDialogDescription className="font-medium text-muted-foreground/80">
                              This will delete ALL your current scores and restore the default subject registry (Structural Theory, CMAT, Diff Cal, Integral Cal, and Strema). This cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="rounded-xl text-[10px] font-black uppercase tracking-widest border-none hover:bg-muted shadow-none">Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={handleHardReset} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-xl font-black uppercase tracking-widest text-[10px] px-6 shadow-sm shadow-destructive/20 transition-all active:scale-95">Reset Registry</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </ScrollArea>
                </DrawerContent>
              </Drawer>
            </AlertDialog>
          </div>
        </main>
      </ScrollArea>
    </div>
  );
});

export default ModernGradeCalculator;
