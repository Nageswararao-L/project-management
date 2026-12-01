import { formatUsd, type Project, SavingsApprovalStage } from '@pm/shared';
import { Card, Flex, Segmented, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { type ProjectFilters, useProjects } from '../api/hooks';
import { ApprovalStageTag } from '../components/tags';
import { MemberAvatar } from '../components/MemberAvatar';
import { formatDate, formatHours } from '../utils/format';

type View = 'waiting' | 'inApproval' | 'approved' | 'notSent';

const VIEW_OPTIONS: { value: View; label: string }[] = [
  { value: 'waiting', label: 'Waiting for me' },
  { value: 'inApproval', label: 'In approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'notSent', label: 'Not sent' },
];

const VIEW_FILTERS: Record<View, ProjectFilters> = {
  waiting: { waitingForMe: true },
  inApproval: {
    approvalStage: [
      SavingsApprovalStage.WaitingManager,
      SavingsApprovalStage.WaitingFinance,
      SavingsApprovalStage.WaitingCeo,
    ],
  },
  approved: { approvalStage: [SavingsApprovalStage.Approved] },
  notSent: { approvalStage: [SavingsApprovalStage.NotSent] },
};

const signed = (value: number | null | undefined, text: string) =>
  value === null || value === undefined ? (
    '—'
  ) : (
    <Typography.Text type={value < 0 ? 'danger' : undefined}>
      {text}
    </Typography.Text>
  );

const columns: ColumnsType<Project> = [
  {
    title: 'Project',
    dataIndex: 'name',
    render: (name: string, p) => (
      <Flex vertical>
        <Link to={`/projects/${p.id}`}>{name}</Link>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {p.code}
        </Typography.Text>
      </Flex>
    ),
  },
  {
    title: 'Department',
    key: 'department',
    width: 170,
    render: (_, p) => p.department?.name ?? '—',
  },
  {
    title: 'Lead',
    dataIndex: 'manager',
    width: 170,
    render: (m) => <MemberAvatar member={m} />,
  },
  {
    title: 'Saved / month',
    key: 'perMonth',
    width: 170,
    render: (_, p) => {
      const c = p.savings?.calc;
      if (!c) return '—';
      return (
        <Space size={4} separator="·">
          {signed(c.savedHoursPerMonth, formatHours(c.savedHoursPerMonth))}
          {c.savedCostPerMonth !== null &&
            signed(c.savedCostPerMonth, formatUsd(c.savedCostPerMonth))}
        </Space>
      );
    },
  },
  {
    title: 'Saved / year',
    key: 'perYear',
    width: 140,
    render: (_, p) => {
      const v = p.savings?.calc?.savedCostPerYear;
      return signed(v, v === null || v === undefined ? '' : formatUsd(v));
    },
  },
  {
    title: 'Stage',
    key: 'stage',
    width: 160,
    render: (_, p) =>
      p.savings ? <ApprovalStageTag stage={p.savings.stage} /> : '—',
  },
  {
    title: 'Sent on',
    key: 'sentAt',
    width: 130,
    render: (_, p) => formatDate(p.savings?.sentAt),
  },
];

export function ApprovalsPage() {
  const [view, setView] = useState<View>('waiting');
  const { data = [], isLoading } = useProjects(VIEW_FILTERS[view]);
  const projects = data.filter((p) => p.savings?.calc);

  return (
    <Flex vertical gap={16}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        Approvals
      </Typography.Title>
      <Card size="small">
        <Segmented value={view} onChange={setView} options={VIEW_OPTIONS} />
      </Card>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={projects}
        loading={isLoading}
        scroll={{ x: 900 }}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={
          view === 'waiting'
            ? { emptyText: 'Nothing is waiting for your approval.' }
            : undefined
        }
      />
    </Flex>
  );
}
