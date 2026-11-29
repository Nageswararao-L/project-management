import { type DashboardSavings, formatUsd } from '@pm/shared';
import { Card, Table, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { formatHours } from '../utils/format';

interface Row {
  key: string;
  label: string;
  projects: number;
  hours: number;
  month: number;
  year: number;
}

export function SavingsSummaryCard({ savings }: { savings: DashboardSavings }) {
  const row = (
    key: string,
    label: string,
    t: DashboardSavings['approvedAchieved'],
  ): Row => ({
    key,
    label,
    projects: t.projects,
    hours: t.savedHoursPerMonth,
    month: t.savedCostPerMonth,
    year: t.savedCostPerYear,
  });
  const rows = [
    row('achieved', 'Approved — achieved', savings.approvedAchieved),
    row('expected', 'Approved — expected', savings.approvedExpected),
    row('waiting', 'Waiting for approval', savings.waiting),
    row('notSent', 'Not sent', savings.notSent),
  ];

  return (
    <Card
      title="Savings"
      extra={
        savings.waitingForMe > 0 ? (
          <Link to="/approvals">
            {savings.waitingForMe} waiting for your approval →
          </Link>
        ) : undefined
      }
    >
      <Table<Row>
        rowKey="key"
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ x: 560 }}
        columns={[
          { title: '', dataIndex: 'label' },
          { title: 'Projects', dataIndex: 'projects', align: 'right' },
          {
            title: 'Hours / month',
            dataIndex: 'hours',
            align: 'right',
            render: (v: number) => (
              <Typography.Text type={v < 0 ? 'danger' : undefined}>
                {formatHours(v)}
              </Typography.Text>
            ),
          },
          {
            title: 'Saved / month',
            dataIndex: 'month',
            align: 'right',
            render: (v: number) => (
              <Typography.Text type={v < 0 ? 'danger' : undefined}>
                {formatUsd(v)}
              </Typography.Text>
            ),
          },
          {
            title: 'Saved / year',
            dataIndex: 'year',
            align: 'right',
            render: (v: number) => (
              <Typography.Text type={v < 0 ? 'danger' : undefined}>
                {formatUsd(v)}
              </Typography.Text>
            ),
          },
        ]}
      />
    </Card>
  );
}
