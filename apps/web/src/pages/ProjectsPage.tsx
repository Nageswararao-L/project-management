import {
  BarsOutlined,
  EditOutlined,
  PlusOutlined,
  ScheduleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  CLOSED_PROJECT_STATUSES,
  formatUsd,
  PRIORITY_LABELS,
  type Project,
  ProjectStatus,
} from '@pm/shared';
import {
  Button,
  Card,
  Flex,
  Input,
  Progress,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  type ProjectFilters,
  useBrands,
  useDepartments,
  useMembers,
  useProjects,
} from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DeleteProjectButton } from '../components/DeleteProjectButton';
import { GanttChart } from '../components/GanttChart';
import { MemberAvatar } from '../components/MemberAvatar';
import { ProjectFormDrawer } from '../components/ProjectFormDrawer';
import {
  ApprovalStageTag,
  HEALTH_OPTIONS,
  HealthBadge,
  PRIORITY_OPTIONS,
  PriorityTag,
  PROJECT_STATUS_HEX,
  PROJECT_STATUS_OPTIONS,
  ProjectStatusTag,
} from '../components/tags';
import dayjs from 'dayjs';
import {
  durationDays,
  formatDate,
  formatHours,
  relativeDays,
} from '../utils/format';
import { useDebounced } from '../utils/useDebounced';

const PRIORITY_ORDER = Object.keys(PRIORITY_LABELS);

export function ProjectsPage() {
  const navigate = useNavigate();
  const { canManage, canViewPortfolio, canSeeSavings } = useAuth();
  const [filters, setFilters] = useState<ProjectFilters>({});
  const [view, setView] = useState<'table' | 'timeline'>('table');
  const [drawer, setDrawer] = useState<{ open: boolean; project?: Project }>({
    open: false,
  });
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search);
  const { data: projects = [], isLoading } = useProjects({
    ...filters,
    search: debouncedSearch,
  });
  const { data: members = [] } = useMembers();
  const { data: departments = [] } = useDepartments();
  const { data: brands = [] } = useBrands();

  const update = (patch: Partial<ProjectFilters>) =>
    setFilters((f) => ({ ...f, ...patch }));

  const savingsColumns: ColumnsType<Project> = [
    {
      key: 'savedPerMonth',
      title: 'Saved / month',
      width: 160,
      render: (_, p) => {
        const calc = p.savings?.calc;
        if (!calc) return '—';
        const { savedHoursPerMonth: h, savedCostPerMonth: cost } = calc;
        return (
          <Space size={4} separator="·">
            <Typography.Text type={h < 0 ? 'danger' : undefined}>
              {formatHours(h)}
            </Typography.Text>
            {cost !== null && (
              <Typography.Text type={cost < 0 ? 'danger' : undefined}>
                {formatUsd(cost)}
              </Typography.Text>
            )}
          </Space>
        );
      },
    },
    {
      key: 'approval',
      title: 'Approval',
      width: 140,
      render: (_, p) =>
        p.savings ? <ApprovalStageTag stage={p.savings.stage} /> : '—',
    },
  ];

  const allColumns: ColumnsType<Project> = [
    {
      title: 'Project',
      dataIndex: 'name',
      fixed: 'left',
      width: 205,
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string, p) => (
        <Flex vertical>
          <Typography.Text strong>{name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {p.code}
            {p.department && ` · ${p.department.name}`}
          </Typography.Text>
        </Flex>
      ),
    },
    {
      title: 'Brands',
      key: 'brands',
      width: 180,
      render: (_, p) =>
        p.brands.length
          ? p.brands.map((b) => <Tag key={b.id}>{b.name}</Tag>)
          : '—',
    },
    {
      title: 'Manager',
      dataIndex: 'manager',
      width: 160,
      render: (m) => <MemberAvatar member={m} />,
    },
    {
      title: 'Start',
      dataIndex: 'startDate',
      width: 130,
      sorter: (a, b) => a.startDate.localeCompare(b.startDate),
      render: formatDate,
    },
    {
      title: 'End',
      dataIndex: 'endDate',
      width: 125,
      defaultSortOrder: 'ascend',
      sorter: (a, b) => a.endDate.localeCompare(b.endDate),
      render: (end: string, p) => (
        <Flex vertical>
          <Tooltip title={`${durationDays(p.startDate, p.endDate)} days`}>
            <span>{formatDate(end)}</span>
          </Tooltip>
          {!CLOSED_PROJECT_STATUSES.includes(p.status) && (
            <Typography.Text
              type={end < dayjs().format('YYYY-MM-DD') ? 'danger' : 'secondary'}
              style={{ fontSize: 12 }}
            >
              {relativeDays(end)}
            </Typography.Text>
          )}
        </Flex>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 120,
      render: (s) => <ProjectStatusTag status={s} />,
    },
    {
      title: 'Priority',
      dataIndex: 'priority',
      width: 110,
      sorter: (a, b) =>
        PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority),
      render: (p) => <PriorityTag priority={p} />,
    },
    {
      title: 'Health',
      dataIndex: 'health',
      width: 110,
      render: (h) => <HealthBadge health={h} />,
    },
    {
      title: 'Progress',
      dataIndex: 'progress',
      width: 150,
      sorter: (a, b) => a.progress - b.progress,
      render: (progress: number, p) => (
        <Tooltip
          title={`${p.completedTaskCount} of ${p.taskCount} tasks done${p.overdueTaskCount ? `, ${p.overdueTaskCount} overdue` : ''}`}
        >
          <Flex vertical>
            <Progress percent={progress} size="small" />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {p.completedTaskCount}/{p.taskCount} tasks
            </Typography.Text>
          </Flex>
        </Tooltip>
      ),
    },
    ...(canSeeSavings ? savingsColumns : []),
    {
      key: 'actions',
      width: 90,
      fixed: 'right',
      align: 'right',
      render: (_, p) => (
        <Space size={0} onClick={(e) => e.stopPropagation()}>
          <Tooltip title="Edit">
            <Button
              type="text"
              icon={<EditOutlined />}
              onClick={() => setDrawer({ open: true, project: p })}
            />
          </Tooltip>
          <DeleteProjectButton project={p} compact />
        </Space>
      ),
    },
  ];
  const columns = canManage
    ? allColumns
    : allColumns.filter((c) => c.key !== 'actions');

  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {canViewPortfolio ? 'Projects' : 'My projects'}
        </Typography.Title>
        <Space wrap>
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'table', icon: <BarsOutlined />, label: 'List' },
              {
                value: 'timeline',
                icon: <ScheduleOutlined />,
                label: 'Timeline',
              },
            ]}
          />
          {canManage && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setDrawer({ open: true })}
            >
              New project
            </Button>
          )}
        </Space>
      </Flex>

      <Card size="small">
        <Flex wrap gap={8}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search code, name, department or brand"
            style={{ width: 260 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Status"
            style={{ minWidth: 200 }}
            options={PROJECT_STATUS_OPTIONS}
            onChange={(status: ProjectStatus[]) => update({ status })}
          />
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Priority"
            style={{ minWidth: 160 }}
            options={PRIORITY_OPTIONS}
            onChange={(priority) => update({ priority })}
          />
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Health"
            style={{ minWidth: 160 }}
            options={HEALTH_OPTIONS}
            onChange={(health) => update({ health })}
          />
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Manager"
            style={{ minWidth: 180 }}
            options={members.map((m) => ({ value: m.id, label: m.name }))}
            onChange={(managerId?: number) => update({ managerId })}
          />
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Department"
            style={{ minWidth: 180 }}
            options={departments.map((d) => ({ value: d.id, label: d.name }))}
            onChange={(departmentId?: number) => update({ departmentId })}
          />
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Brand"
            style={{ minWidth: 160 }}
            options={brands.map((b) => ({ value: b.id, label: b.name }))}
            onChange={(brandId?: number) => update({ brandId })}
          />
        </Flex>
      </Card>

      {view === 'table' ? (
        <Table
          rowKey="id"
          columns={columns}
          dataSource={projects}
          loading={isLoading}
          scroll={{ x: canSeeSavings ? 1680 : 1380 }}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          onRow={(p) => ({
            onClick: () => navigate(`/projects/${p.id}`),
            style: { cursor: 'pointer' },
          })}
        />
      ) : (
        <Card>
          <GanttChart
            items={projects.map((p) => ({
              id: p.id,
              label: (
                <Flex vertical>
                  <Typography.Text strong ellipsis>
                    {p.name}
                  </Typography.Text>
                  <HealthBadge health={p.health} />
                </Flex>
              ),
              start: p.startDate,
              end: p.endDate,
              progress: p.progress,
              color: PROJECT_STATUS_HEX[p.status],
              tooltip: (
                <strong>
                  {p.code} · {p.name}
                </strong>
              ),
              onClick: () => navigate(`/projects/${p.id}`),
            }))}
          />
        </Card>
      )}

      <ProjectFormDrawer
        open={drawer.open}
        project={drawer.project}
        onClose={() => setDrawer({ open: false })}
        onSaved={(p) => !drawer.project && navigate(`/projects/${p.id}`)}
      />
    </Flex>
  );
}
