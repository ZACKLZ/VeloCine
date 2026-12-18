import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { MediaCard } from '../components/MediaCard';
import { api } from '../lib/api';
import type { EmbyItem } from '../types';

interface LibraryPageProps {
  libraryId: string;
  title: string;
  searchQuery?: string;
  onBack: () => void;
  onSelectItem: (item: EmbyItem) => void;
}

const PAGE_SIZE = 36;

export function LibraryPage({
  libraryId,
  title,
  searchQuery,
  onBack,
  onSelectItem,
}: LibraryPageProps) {
  const [items, setItems] = useState<EmbyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [sortBy, setSortBy] = useState('DateCreated,SortName');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setPage(0);
  }, [libraryId, searchQuery, sortBy]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const req = searchQuery
      ? api.search(searchQuery)
      : api.getLibraryItems(libraryId, {
          sortBy,
          sortOrder: sortBy.startsWith('SortName') ? 'Ascending' : 'Descending',
          startIndex: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        });

    req
      .then((res) => {
        if (!active) return;
        setItems(res.Items || []);
        setTotal(res.TotalRecordCount || 0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [libraryId, searchQuery, sortBy, page]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white hover:bg-white/10"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-white">{title}</h1>
            <p className="text-xs text-slate-400">共 {total} 项</p>
          </div>
        </div>

        {!searchQuery && (
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="h-11 rounded-xl border border-white/10 bg-[#111827] px-3.5 text-sm text-white outline-none focus:border-sky-500"
          >
            <option value="DateCreated,SortName">最近添加</option>
            <option value="PremiereDate,SortName">上映日期</option>
            <option value="CommunityRating,SortName">评分排序</option>
            <option value="SortName">名称排序</option>
          </select>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-12 text-center text-sm text-slate-400">
          没有找到相关影视内容
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((item) => (
            <MediaCard key={item.Id} item={item} onSelect={onSelectItem} />
          ))}
        </div>
      )}

      {!searchQuery && totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="inline-flex h-11 items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-4 text-sm text-white disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            上一页
          </button>
          <span className="text-xs text-slate-300">
            第 {page + 1} / {totalPages} 页
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex h-11 items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-4 text-sm text-white disabled:opacity-40"
          >
            下一页
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
