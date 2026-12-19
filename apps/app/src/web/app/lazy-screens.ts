import { lazy } from 'react';

/**
 * Màn tải khi mở (T32): lần tải đầu chỉ có màn Hôm nay, đăng nhập và khung app, để JS gzip dưới
 * 200 KB. Service worker precache mọi chunk nên offline vẫn mở được các màn này.
 */
export const ActivityHistoryScreen = lazy(() =>
  import('../features/activity/ActivityHistoryScreen').then((m) => ({
    default: m.ActivityHistoryScreen,
  })),
);
export const ActivityReviewScreen = lazy(() =>
  import('../features/activity/ActivityReviewScreen').then((m) => ({
    default: m.ActivityReviewScreen,
  })),
);
export const CheckinScreen = lazy(() =>
  import('../features/checkin/CheckinScreen').then((m) => ({ default: m.CheckinScreen })),
);
export const OnboardingScreen = lazy(() =>
  import('../features/profile/OnboardingScreen').then((m) => ({ default: m.OnboardingScreen })),
);
export const PlanDataScreen = lazy(() =>
  import('../features/profile/PlanDataScreen').then((m) => ({ default: m.PlanDataScreen })),
);
export const SecurityScreen = lazy(() =>
  import('../features/auth/SecurityScreen').then((m) => ({ default: m.SecurityScreen })),
);
export const RecoveryScreen = lazy(() =>
  import('../features/auth/RecoveryScreen').then((m) => ({ default: m.RecoveryScreen })),
);
export const SetupScreen = lazy(() =>
  import('../features/auth/SetupScreen').then((m) => ({ default: m.SetupScreen })),
);
export const InsightsScreen = lazy(() =>
  import('../features/insights/InsightsScreen').then((m) => ({ default: m.InsightsScreen })),
);
export const ProposalsScreen = lazy(() =>
  import('../features/proposals/ProposalsScreen').then((m) => ({ default: m.ProposalsScreen })),
);
export const PlanCheckScreen = lazy(() =>
  import('../features/plans/PlanCheckScreen').then((m) => ({ default: m.PlanCheckScreen })),
);
export const CrazyFlow = lazy(() =>
  import('../features/plans/CrazyFlow').then((m) => ({ default: m.CrazyFlow })),
);
export const PlansScreen = lazy(() =>
  import('../features/plans/PlansScreen').then((m) => ({ default: m.PlansScreen })),
);
export const SavedPlanScreen = lazy(() =>
  import('../features/plans/SavedPlanScreen').then((m) => ({ default: m.SavedPlanScreen })),
);
export const PlanWizardScreen = lazy(() =>
  import('../features/plans/PlanWizardScreen').then((m) => ({ default: m.PlanWizardScreen })),
);
export const PlanImportScreen = lazy(() =>
  import('../features/plans/PlanImportScreen').then((m) => ({ default: m.PlanImportScreen })),
);
export const WorkoutEditScreen = lazy(() =>
  import('../features/plans/WorkoutEditScreen').then((m) => ({ default: m.WorkoutEditScreen })),
);
export const RescheduleWeekScreen = lazy(() =>
  import('../features/plans/RescheduleWeekScreen').then((m) => ({
    default: m.RescheduleWeekScreen,
  })),
);
