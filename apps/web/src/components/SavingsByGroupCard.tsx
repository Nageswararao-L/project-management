import {
  type DashboardSavings,
  formatUsd,
  type GroupSavings,
} from '@pm/shared';
import { Card, Empty, Flex, Table, Typography } from 'antd';

function GroupTable({
  title,
  rows,
  note,
}: {
  title: string;
  rows: GroupSavings[];
  note?: string;
}) {
  return (
    <Flex vertical gap={8}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        {title}
      </Typography.Title>
      <Table<GroupSavings>
        rowKey={(r) => r.id ?? 'none'}
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ x: 480 }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="No approved or in-approval savings yet."
            />
          ),
        }}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          { title: 'Projects', dataIndex: 'projects', align: 'right' },
          {
            title: 'Approved / year',
            dataIndex: 'approvedPerYear',
            align: 'right',
            render: (v: number) => formatUsd(v),
          },
          {
            title: 'In approval / year',
            dataIndex: 'inApprovalPerYear',
            align: 'right',
            render: (v: number) => formatUsd(v),
          },
        ]}
      />
      {note && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {note}
        </Typography.Text>
      )}
    </Flex>
  );
}

export function SavingsByGroupCard({ savings }: { savings: DashboardSavings }) {
  return (
    <Card>
      <Flex vertical gap={24}>
        <GroupTable title="Savings by department" rows={savings.byDepartment} />
        <GroupTable
          title="Savings by brand"
          rows={savings.byBrand}
          note="A project shared by several brands counts in full for each brand, so brand totals can add up to more than the overall total."
        />
      </Flex>
    </Card>
  );
}
