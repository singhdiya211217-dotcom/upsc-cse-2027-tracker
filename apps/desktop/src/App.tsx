import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Diya } from './components/illustrations';
import { Layout } from './components/Layout';
import { Card, Notice } from './components/ui';
import { getBackendStatus, type BackendStatus } from './lib/backend';
import { makeTrpcClient, TRPCProvider, useTRPC } from './lib/trpc';
import { MODULES } from './modules';
import { ComingSoon } from './pages/ComingSoon';
import { Dashboard } from './pages/Dashboard';
import { ActivitySettings, AppearanceSettings, BackupSettings, CoachingSettings, ExamCycleSettings, RegionSettings, RevisionSettings, PrelimsSettings, ReadinessSettings, TargetsSettings } from './pages/settings';
import { ReadinessPage, WeakPage } from './pages/analytics/Readiness';
import { ChartsPage } from './pages/analytics/Charts';
import { Explorer } from './pages/syllabus/Explorer';
import { AlertSettings, AlertsPage, ExportsPage, PrintReport } from './pages/AlertsExports';
import { SetsPage } from './pages/prelims/Sets';
import { SetEditorRoute } from './pages/prelims/SetEditor';
import { QuestionBank } from './pages/prelims/Bank';
import { PracticeAnalytics } from './pages/prelims/Analytics';
import { AnswerEditorRoute } from './pages/mains/AnswerEditor';
import { ActionsPage, AnswersPage, PaperEditorRoute, PapersPage } from './pages/mains/Lists';
import { MainsAnalytics } from './pages/mains/Analytics';
import { DafPage, NotesPage, QuestionsPage } from './pages/interview/Prep';
import { InterviewOverview, MockEditorRoute, MocksPage } from './pages/interview/Mocks';
import { RevisionDue } from './pages/revision/Due';
import { RevisionStatus } from './pages/revision/Status';
import { Retention } from './pages/revision/Retention';
import { TopicHistory } from './pages/revision/TopicHistory';
import { Library } from './pages/resources/Library';
import { ResourceDetail } from './pages/resources/ResourceDetail';
import { ResourcesOverview } from './pages/resources/Overview';
import { TimerPage } from './pages/tracker/TimerPage';
import { ActivityLog } from './pages/tracker/ActivityLog';
import { Hours } from './pages/tracker/Hours';
import { Today } from './pages/planner/Today';
import { Week } from './pages/planner/Week';
import { CalendarPage } from './pages/CalendarPage';
import { SubjectDetail, SyllabusSubjects } from './pages/Syllabus';
import { TreeEditor } from './pages/syllabus/TreeEditor';
import { StageMapping } from './pages/syllabus/StageMapping';
import { Weights } from './pages/syllabus/Weights';
import { Checklists } from './pages/syllabus/Checklists';
import { ImportReview } from './pages/syllabus/ImportReview';
import { OptionalPaper } from './pages/syllabus/OptionalPaper';
import { BackendContext } from './lib/backendContext';
import { DataAboutSettings } from './pages/settings/DataAbout';
import { HelpPage } from './pages/settings/Help';

/** Pages built so far, keyed by "module/slug". Everything else is an honest placeholder. */
const BUILT: Record<string, ReactNode> = {
  'dashboard/': <Dashboard />,
  'syllabus/': <SyllabusSubjects />,
  'syllabus/import': <ImportReview />,
  'syllabus/tree': <TreeEditor />,
  'syllabus/mapping': <StageMapping />,
  'syllabus/weights': <Weights />,
  'syllabus/checklists': <Checklists />,
  'optional/': <OptionalPaper paper="I" />,
  'optional/paper-2': <OptionalPaper paper="II" />,
  'settings/': <ExamCycleSettings />,
  'settings/targets': <TargetsSettings />,
  'settings/region': <RegionSettings />,
  'settings/backup': <BackupSettings />,
  'settings/appearance': <AppearanceSettings />,
  'settings/activity': <ActivitySettings />,
  'settings/coaching': <CoachingSettings />,
  'resources/': <ResourcesOverview />,
  'resources/library': <Library />,
  'resources/videos': <Library only="VIDEO_LECTURES" />,
  'tracker/': <TimerPage />,
  'tracker/log': <ActivityLog />,
  'tracker/hours': <Hours />,
  'planner/': <Today />,
  'planner/week': <Week />,
  'calendar/': <CalendarPage />,
  'revision/': <RevisionDue />,
  'revision/status': <RevisionStatus />,
  'revision/retention': <Retention />,
  'settings/revision': <RevisionSettings />,
  'settings/prelims': <PrelimsSettings />,
  'prelims/': <SetsPage kind="PRACTICE" />,
  'prelims/tests': <SetsPage kind="TEST" />,
  'prelims/bank': <QuestionBank />,
  'prelims/analytics': <PracticeAnalytics />,
  'mains/': <AnswersPage />,
  'mains/tests': <PapersPage />,
  'mains/actions': <ActionsPage />,
  'mains/analytics': <MainsAnalytics />,
  'interview/': <InterviewOverview />,
  'interview/daf': <DafPage />,
  'interview/questions': <QuestionsPage />,
  'interview/notes': <NotesPage />,
  'interview/mocks': <MocksPage />,
  'analytics/': <ReadinessPage />,
  'analytics/weaknesses': <WeakPage />,
  'analytics/charts': <ChartsPage />,
  'settings/readiness': <ReadinessSettings />,
  'settings/alerts': <AlertSettings />,
  'settings/exports': <ExportsPage />,
  'settings/data': <DataAboutSettings />,
  'settings/help': <HelpPage />,
  'syllabus/explorer': <Explorer />,
};

function ThemeSync() {
  const trpc = useTRPC();
  const q = useQuery(trpc.settings.get.queryOptions());
  const theme = q.data?.activeThemeId ?? 'plain';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return null;
}

function Splash({ status }: { status: BackendStatus }) {
  return (
    <div className="flex h-full items-center justify-center bg-bg p-8">
      <Card className="flex w-full max-w-md flex-col items-center gap-4 py-10 text-center">
        <Diya size={96} className={status.state === 'starting' ? 'animate-pulse' : ''} />
        {status.state === 'failed' ? (
          <>
            <h1 className="font-display text-xl font-bold">The local database could not start</h1>
            <Notice tone="error">{status.message}</Notice>
            <p className="text-sm text-ink-muted">Your data has not been changed. Details are in the log folder: %APPDATA%\UPSC-CSE-2027\logs</p>
          </>
        ) : (
          <>
            <h1 className="font-display text-xl font-bold">Lighting the diya…</h1>
            <p className="text-sm text-ink-muted">Starting your local database. The very first start takes about half a minute.</p>
          </>
        )}
      </Card>
    </div>
  );
}

function useBackend(): BackendStatus {
  const [status, setStatus] = useState<BackendStatus>({ state: 'starting' });
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const s = await getBackendStatus();
        if (!alive) return;
        setStatus(s);
        if (s.state === 'starting') setTimeout(tick, 400);
      } catch (err) {
        if (alive) setStatus({ state: 'failed', message: String(err) });
      }
    };
    void tick();
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

export function App() {
  const status = useBackend();
  const queryClient = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }), []);
  const trpcClient = useMemo(() => (status.state === 'ready' ? makeTrpcClient(status.info) : null), [status]);

  if (status.state !== 'ready' || !trpcClient) return <Splash status={status} />;

  return (
    <BackendContext.Provider value={status.info}>
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ThemeSync />
        <HashRouter>
          <Routes>
            <Route path="/print/:dataset" element={<PrintReport />} />
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              {MODULES.flatMap((m) =>
                m.sidebar.map((item) => (
                  <Route
                    key={`${m.key}/${item.slug}`}
                    path={item.slug ? `${m.path}/${item.slug}` : m.path}
                    element={BUILT[`${m.key}/${item.slug}`] ?? <ComingSoon module={m} item={item} />}
                  />
                )),
              )}
              <Route path="/syllabus/subject/:key" element={<SubjectDetail />} />
              <Route path="/resources/r/:id" element={<ResourceDetail />} />
              <Route path="/revision/topic/:nodeId" element={<TopicHistory />} />
              <Route path="/prelims/set/:id" element={<SetEditorRoute />} />
              <Route path="/mains/answer/:id" element={<AnswerEditorRoute />} />
              <Route path="/mains/paper/:id" element={<PaperEditorRoute />} />
              <Route path="/interview/mock/:id" element={<MockEditorRoute />} />
              <Route path="/alerts" element={<AlertsPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>
        </HashRouter>
      </TRPCProvider>
    </QueryClientProvider>
    </BackendContext.Provider>
  );
}
