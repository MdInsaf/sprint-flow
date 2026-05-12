import { useEffect, useMemo, useState } from 'react';
import { useTasks, useTeamMembers, useDebounce } from '@/hooks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MultiSelect } from '@/components/ui/multi-select';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FilterSheet } from '@/components/FilterSheet';
import { Bug, CheckCircle2, AlertCircle, RefreshCcw } from 'lucide-react';
import { usePersistedPageState } from '@/hooks/use-persisted-page-state';

interface BugSummaryFilters {
  owner: string[];
  severity: string[];
  status: string[];
  type: string[];
  startDate: string;
  endDate: string;
}

const BUG_SUMMARY_FILTERS_INITIAL: BugSummaryFilters = {
  owner: [],
  severity: [],
  status: [],
  type: [],
  startDate: '',
  endDate: '',
};

export default function BugSummary() {
  const { data: teamMembers = [], isLoading: membersLoading } = useTeamMembers();
  const { data: allTasks = [], isLoading: tasksLoading } = useTasks();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterState, setFilterState, resetFilters] = usePersistedPageState<BugSummaryFilters>(
    'bug-summary-filters',
    BUG_SUMMARY_FILTERS_INITIAL,
  );
  const {
    owner: filterOwner,
    severity: filterSeverity,
    status: filterStatus,
    type: filterType,
    startDate: filterStartDate,
    endDate: filterEndDate,
  } = filterState;
  const [searchQuery, setSearchQuery] = useState<string>('');
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [pageSize, setPageSize] = useState('10');
  const [currentPage, setCurrentPage] = useState(1);
  const activeFilterCount =
    (filterOwner.length > 0 ? 1 : 0) +
    (filterSeverity.length > 0 ? 1 : 0) +
    (filterStatus.length > 0 ? 1 : 0) +
    (filterType.length > 0 ? 1 : 0) +
    (filterStartDate ? 1 : 0) +
    (filterEndDate ? 1 : 0);

  const bugs = useMemo(() => {
    let items = allTasks.filter((t) => t.type === 'Bug' || t.type === 'Change');
    if (filterOwner.length > 0) {
      items = items.filter((b) => filterOwner.includes(b.owner_id || ''));
    }
    if (filterSeverity.length > 0) {
      items = items.filter((b) => filterSeverity.includes(b.priority || ''));
    }
    if (filterStatus.length > 0) {
      items = items.filter((b) => filterStatus.includes(b.status || ''));
    }
    if (filterType.length > 0) {
      items = items.filter((b) => filterType.includes(b.type || ''));
    }
    if (filterStartDate || filterEndDate) {
      items = items.filter((b) => {
        const created = b.created_date || '';
        if (!created) return false;
        if (filterStartDate && created < filterStartDate) return false;
        if (filterEndDate && created > filterEndDate) return false;
        return true;
      });
    }
    if (debouncedSearch.trim()) {
      const term = debouncedSearch.toLowerCase();
      items = items.filter(
        (b) =>
          (b.title || '').toLowerCase().includes(term) ||
          (b.module || '').toLowerCase().includes(term) ||
          (b.description || '').toLowerCase().includes(term) ||
          (b.steps_to_reproduce || '').toLowerCase().includes(term)
      );
    }
    return items;
  }, [allTasks, filterOwner, filterSeverity, filterStatus, filterType, filterStartDate, filterEndDate, debouncedSearch]);

  const bugOnly = bugs.filter((b) => b.type === 'Bug');
  const changeOnly = bugs.filter((b) => b.type === 'Change');
  const openBugCount = bugOnly.filter((b) => b.status !== 'Closed' && b.status !== 'Done').length;
  const openChangeCount = changeOnly.filter((b) => b.status !== 'Closed' && b.status !== 'Done').length;
  const closedBugCount = bugOnly.filter((b) => b.status === 'Closed' || b.status === 'Done').length;
  const closedChangeCount = changeOnly.filter((b) => b.status === 'Closed' || b.status === 'Done').length;
  const bySeverity: Record<string, number> = {};
  bugs.forEach((b) => {
    const key = b.priority || 'Unspecified';
    bySeverity[key] = (bySeverity[key] || 0) + 1;
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [filterOwner, filterSeverity, filterStatus, filterType, filterStartDate, filterEndDate, debouncedSearch]);

  const sortedBugs = useMemo(
    () =>
      bugs
        .slice()
        .sort((a, b) => {
          const dateCompare = (b.created_date || '').localeCompare(a.created_date || '');
          if (dateCompare !== 0) return dateCompare;
          return (b.id || '').localeCompare(a.id || '');
        }),
    [bugs]
  );

  const pageSizeValue = Number.parseInt(pageSize, 10) || 10;
  const totalPages = Math.max(1, Math.ceil(sortedBugs.length / pageSizeValue));
  const clampedPage = Math.min(currentPage, totalPages);
  const pageStart = (clampedPage - 1) * pageSizeValue;
  const pageEnd = pageStart + pageSizeValue;
  const pagedBugs = sortedBugs.slice(pageStart, pageEnd);

  if (membersLoading || tasksLoading) return null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="space-y-3">
        <div>
          <h1 className="text-2xl font-semibold">Bugs Summary</h1>
          <p className="text-muted-foreground">Overview of bugs and changes across sprints</p>
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
          <FilterSheet
            title="Bug Summary Filters"
            description="These filters stay on the summary page until you clear them."
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            onClear={resetFilters}
            activeCount={activeFilterCount}
          >
            <MultiSelect
              variant="inline"
              label="Assignee"
              allLabel="All Assignees"
              options={teamMembers
                .filter((m) =>
                  m.role === 'Developer' ||
                  m.role === 'Associate' ||
                  m.role === 'Security' ||
                  m.role === 'QA' ||
                  m.role === 'Manager',
                )
                .map((m) => ({ label: m.name, value: m.id }))}
              value={filterOwner}
              onChange={(value) => setFilterState((prev) => ({ ...prev, owner: value }))}
            />

            <MultiSelect
              variant="inline"
              label="Severity"
              allLabel="All Severities"
              options={[
                { label: 'Blocker', value: 'Blocker' },
                { label: 'High', value: 'High' },
                { label: 'Medium', value: 'Medium' },
                { label: 'Low', value: 'Low' },
              ]}
              value={filterSeverity}
              onChange={(value) => setFilterState((prev) => ({ ...prev, severity: value }))}
            />

            <MultiSelect
              variant="inline"
              label="Status"
              allLabel="All Statuses"
              options={[
                { label: 'To Do', value: 'To Do' },
                { label: 'In Progress', value: 'In Progress' },
                { label: 'Fixed', value: 'Fixed' },
                { label: 'Reopen', value: 'Reopen' },
                { label: 'Closed', value: 'Closed' },
                { label: 'Done', value: 'Done' },
              ]}
              value={filterStatus}
              onChange={(value) => setFilterState((prev) => ({ ...prev, status: value }))}
            />

            <MultiSelect
              variant="inline"
              label="Type"
              allLabel="All Types"
              options={[
                { label: 'Bug', value: 'Bug' },
                { label: 'Change', value: 'Change' },
              ]}
              value={filterType}
              onChange={(value) => setFilterState((prev) => ({ ...prev, type: value }))}
            />

            <div className="space-y-2">
              <Label htmlFor="bug-summary-start">Created from</Label>
              <Input
                id="bug-summary-start"
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterState((prev) => ({ ...prev, startDate: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bug-summary-end">Created to</Label>
              <Input
                id="bug-summary-end"
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterState((prev) => ({ ...prev, endDate: e.target.value }))}
              />
            </div>
          </FilterSheet>

        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search bugs..."
          className="w-full md:w-52"
          aria-label="Search bugs"
        />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-destructive/10">
                <Bug className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Bugs</p>
                <p className="text-2xl font-semibold">{bugOnly.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <RefreshCcw className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Changes</p>
                <p className="text-2xl font-semibold">{changeOnly.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-destructive/10">
                <Bug className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Bugs Opened</p>
                <p className="text-2xl font-semibold">{openBugCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <RefreshCcw className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Changes Opened</p>
                <p className="text-2xl font-semibold">{openChangeCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-warning/10">
                <AlertCircle className="h-5 w-5 text-warning" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Bugs Closed</p>
                <p className="text-2xl font-semibold">{closedBugCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-success/10">
                <CheckCircle2 className="h-5 w-5 text-success" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Changes Closed</p>
                <p className="text-2xl font-semibold">{closedChangeCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">By Severity</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {Object.entries(bySeverity).length === 0 ? (
            <span className="text-sm text-muted-foreground">No data</span>
          ) : (
            Object.entries(bySeverity).map(([sev, count]) => (
              <Badge key={sev} variant="outline" className="text-sm">
                {sev}: {count}
              </Badge>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between pb-3">
          <div className="space-y-1">
            <CardTitle className="text-base">All Bugs/Changes</CardTitle>
            <p className="text-sm text-muted-foreground">Newest items first across the filtered result set</p>
          </div>
          <Badge variant="outline">{sortedBugs.length} total</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
            {pagedBugs.length === 0 ? (
              <div className="text-sm text-muted-foreground">No bugs or changes recorded.</div>
            ) : (
              pagedBugs.map((bug) => {
                const owner = teamMembers.find((member) => member.id === bug.owner_id)?.name || 'Unassigned';
                return (
                  <div
                    key={bug.id}
                    className="flex flex-col gap-3 rounded-lg bg-secondary/50 p-3 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{bug.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {bug.module || 'Unspecified'} | {owner}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Created: {bug.created_date || '-'}{(bug.status === 'Closed' || bug.status === 'Done') && bug.closed_date ? ` | Closed: ${bug.closed_date}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {bug.type || 'Bug'}
                      </Badge>
                      <Badge variant="outline">{bug.priority || 'Priority'}</Badge>
                      <Badge variant={bug.status === 'Closed' || bug.status === 'Done' ? 'success' : 'secondary'}>
                        {bug.status}
                      </Badge>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>
                {sortedBugs.length === 0
                  ? '0'
                  : `${pageStart + 1}-${Math.min(pageEnd, sortedBugs.length)}`} of {sortedBugs.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                disabled={clampedPage === 1}
                className="bg-slate-900 text-white hover:bg-slate-800 border-slate-900 disabled:bg-slate-900/40 disabled:text-white/60"
              >
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={clampedPage === totalPages}
                className="bg-slate-900 text-white hover:bg-slate-800 border-slate-900 disabled:bg-slate-900/40 disabled:text-white/60"
              >
                Next
              </Button>
            </div>

            <Select value={pageSize} onValueChange={setPageSize}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="Rows" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10 rows</SelectItem>
                <SelectItem value="20">20 rows</SelectItem>
                <SelectItem value="50">50 rows</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
