import { useQuery } from '../../lib/hooks';
import { ActivityList } from '../../components/ActivityList';
import { Skeleton, ErrorState } from '../../components/ui';

export function History({ pid }: { pid: number }) {
  const { data, error, loading, reload } = useQuery<any[]>(`/projects/${pid}/activity?limit=200`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <Skeleton />;
  return (
    <div className="max-w-[720px]">
      <p className="text-[13px] text-text-2 mb-5">Toutes les modifications importantes, de la plus récente à la plus ancienne. Les actions effectuées par Claude sont marquées d'un point bleu.</p>
      <ActivityList items={data} />
    </div>
  );
}
