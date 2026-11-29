import {
  CheckOutlined,
  CloseOutlined,
  PlusOutlined,
  SendOutlined,
} from '@ant-design/icons';
import {
  type ApprovalSubject,
  approvalStep,
  formatUsd,
  type Project,
  type ProjectSavingsInfo,
  SAVINGS_FIGURE_KEYS,
  SavingsApprovalAction,
  type SavingsApprovalEvent,
  SavingsApprovalStage,
  type SavingsCalculation,
  type SavingsFigures,
  whyCannotDecide,
  whyCannotSend,
} from '@pm/shared';
import {
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Skeleton,
  Space,
  Steps,
  type StepsProps,
  Table,
  Timeline,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { type ReactNode, useState } from 'react';
import {
  useApproveSavings,
  useRejectSavings,
  useSavingsHistory,
  useSendSavings,
} from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { formatDate, formatHours } from '../utils/format';
import { ApprovalStageTag } from './tags';

const STEP_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Manager',
  2: 'Finance',
  3: 'CEO',
};

const hours = (value: number | null) =>
  value === null ? '—' : formatHours(value);
const usd = (value: number | null) => (value === null ? '—' : formatUsd(value));

/** A saved amount; negative savings show in red. */
function Saved({
  value,
  text,
  percent,
}: {
  value: number;
  text: string;
  percent?: number | null;
}) {
  return (
    <Typography.Text strong type={value < 0 ? 'danger' : undefined}>
      {text}
      {percent != null && ` (${percent}%)`}
    </Typography.Text>
  );
}

interface FiguresRow {
  key: string;
  label: string;
  before?: ReactNode;
  after?: ReactNode;
  saved: ReactNode;
}

const FIGURES_COLUMNS: ColumnsType<FiguresRow> = [
  {
    dataIndex: 'label',
    render: (label) => <Typography.Text>{label}</Typography.Text>,
  },
  { title: 'Before (manual)', dataIndex: 'before', align: 'right' },
  { title: 'After (system)', dataIndex: 'after', align: 'right' },
  { title: 'Saved', dataIndex: 'saved', align: 'right' },
];

function FiguresTable({
  savings,
  calc,
}: {
  savings: ProjectSavingsInfo;
  calc: SavingsCalculation;
}) {
  const rows: FiguresRow[] = [
    {
      key: 'hours',
      label: 'Hours per month',
      before: hours(savings.manualHoursPerMonth),
      after: hours(savings.systemHoursPerMonth),
      saved: (
        <Saved
          value={calc.savedHoursPerMonth}
          text={formatHours(calc.savedHoursPerMonth)}
          percent={calc.savedHoursPercent}
        />
      ),
    },
    {
      key: 'cost',
      label: 'Cost per month',
      before: usd(calc.costBeforePerMonth),
      after: usd(calc.costAfterPerMonth),
      saved:
        calc.savedCostPerMonth === null ? (
          '—'
        ) : (
          <Saved
            value={calc.savedCostPerMonth}
            text={formatUsd(calc.savedCostPerMonth)}
            percent={calc.savedCostPercent}
          />
        ),
    },
    {
      key: 'year',
      label: 'Per year',
      saved: (
        <Space size={4} separator="·">
          <Saved
            value={calc.savedHoursPerYear}
            text={formatHours(calc.savedHoursPerYear)}
          />
          {calc.savedCostPerYear !== null && (
            <Saved
              value={calc.savedCostPerYear}
              text={formatUsd(calc.savedCostPerYear)}
            />
          )}
        </Space>
      ),
    },
  ];
  return (
    <Table
      size="small"
      columns={FIGURES_COLUMNS}
      dataSource={rows}
      pagination={false}
    />
  );
}

/** The figures entered so far, when there are too few to calculate the savings. */
function EnteredFigures({ savings }: { savings: ProjectSavingsInfo }) {
  return (
    <Flex vertical gap={12}>
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2 }}
        items={[
          {
            key: 'manual',
            label: 'Manual hours per month',
            children: hours(savings.manualHoursPerMonth),
          },
          {
            key: 'system',
            label: 'System hours per month',
            children: hours(savings.systemHoursPerMonth),
          },
          {
            key: 'perHour',
            label: 'Cost per hour',
            children: usd(savings.costPerHour),
          },
          {
            key: 'systemCost',
            label: 'System cost per month',
            children: usd(savings.systemCostPerMonth),
          },
        ]}
      />
      <Typography.Text type="secondary">
        Enter manual and system hours to calculate savings.
      </Typography.Text>
    </Flex>
  );
}

/**
 * Events of the current approval round, newest first: everything since the most
 * recent send. Empty before the first send, and after the figures were edited
 * (which voids the round's approvals).
 */
function currentRound(history: SavingsApprovalEvent[]): SavingsApprovalEvent[] {
  const start = history.findIndex(
    (e) =>
      e.action === SavingsApprovalAction.Sent ||
      e.action === SavingsApprovalAction.Restarted,
  );
  if (start < 0 || history[start].action !== SavingsApprovalAction.Sent) {
    return [];
  }
  return history.slice(0, start + 1);
}

const who = (e: SavingsApprovalEvent) => (
  <>
    <div>{e.memberName}</div>
    <div>{formatDate(e.createdAt)}</div>
  </>
);

type StepStatus = NonNullable<StepsProps['status']>;

/** Sent → Manager → Finance → CEO, with names and dates from the current round. */
function ApprovalSteps({
  stage,
  history,
}: {
  stage: SavingsApprovalStage;
  history: SavingsApprovalEvent[];
}) {
  const round = currentRound(history);
  const sent = round.find((e) => e.action === SavingsApprovalAction.Sent);
  // A rejection sends the savings back to Not sent; it ends the round.
  const rejected =
    stage === SavingsApprovalStage.NotSent
      ? round.find((e) => e.action === SavingsApprovalAction.Rejected)
      : undefined;
  const waitingStep = approvalStep(stage);
  const stoppedAt = waitingStep ?? rejected?.step ?? null;

  const steps: NonNullable<StepsProps['items']> = [
    {
      title: 'Sent',
      status:
        stage !== SavingsApprovalStage.NotSent || rejected ? 'finish' : 'wait',
      content: sent && who(sent),
    },
    ...([1, 2, 3] as const).map((step) => {
      let status: StepStatus = 'wait';
      let content: ReactNode;
      if (
        stage === SavingsApprovalStage.Approved ||
        (stoppedAt !== null && step < stoppedAt)
      ) {
        status = 'finish';
        const approved = round.find(
          (e) => e.action === SavingsApprovalAction.Approved && e.step === step,
        );
        content = approved && who(approved);
      } else if (step === waitingStep) {
        status = 'process';
        content = <Typography.Text type="secondary">Waiting</Typography.Text>;
      } else if (rejected && step === rejected.step) {
        status = 'error';
        content = (
          <>
            <div>Rejected by {rejected.memberName}</div>
            <div>{formatDate(rejected.createdAt)}</div>
            <Typography.Paragraph
              type="danger"
              ellipsis={{ rows: 2, tooltip: rejected.comment }}
              style={{ marginBottom: 0 }}
            >
              {rejected.comment}
            </Typography.Paragraph>
          </>
        );
      }
      return { title: STEP_LABELS[step], status, content };
    }),
  ];
  const active = steps.findIndex(
    (s) => s.status === 'process' || s.status === 'error',
  );
  return (
    <Steps
      size="small"
      titlePlacement="vertical"
      current={
        stage === SavingsApprovalStage.Approved ? steps.length - 1 : active
      }
      items={steps}
    />
  );
}

const ACTION_COLORS: Record<SavingsApprovalAction, string> = {
  [SavingsApprovalAction.Sent]: 'blue',
  [SavingsApprovalAction.Approved]: 'green',
  [SavingsApprovalAction.Rejected]: 'red',
  [SavingsApprovalAction.Restarted]: 'gray',
};

function describeEvent(e: SavingsApprovalEvent): string {
  const step = e.step ? STEP_LABELS[e.step] : '';
  switch (e.action) {
    case SavingsApprovalAction.Sent:
      return `Sent for approval by ${e.memberName}`;
    case SavingsApprovalAction.Approved:
      return `${step} step approved by ${e.memberName}`;
    case SavingsApprovalAction.Rejected:
      return `${step} step rejected by ${e.memberName}`;
    case SavingsApprovalAction.Restarted:
      return `Figures changed by ${e.memberName}, approval restarted`;
  }
}

const describeFigures = (f: SavingsFigures) =>
  `Manual ${hours(f.manualHoursPerMonth)} · System ${hours(f.systemHoursPerMonth)} · ` +
  `${usd(f.costPerHour)} per hour · System cost ${usd(f.systemCostPerMonth)} per month`;

function SavingsHistory({
  history,
  loading,
}: {
  history: SavingsApprovalEvent[];
  loading: boolean;
}) {
  return (
    <Flex vertical gap={12}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        History
      </Typography.Title>
      {loading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : history.length ? (
        <Timeline
          items={history.map((e) => ({
            key: e.id,
            color: ACTION_COLORS[e.action],
            content: (
              <Flex vertical>
                <Typography.Text>{describeEvent(e)}</Typography.Text>
                {e.comment && (
                  <Typography.Text
                    type="danger"
                    style={{ whiteSpace: 'pre-wrap' }}
                  >
                    Reason: {e.comment}
                  </Typography.Text>
                )}
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {formatDate(e.createdAt)} · {describeFigures(e.figures)}
                </Typography.Text>
              </Flex>
            ),
          }))}
        />
      ) : (
        <Typography.Text type="secondary">
          Not sent for approval yet.
        </Typography.Text>
      )}
    </Flex>
  );
}

function RejectModal({
  projectId,
  stage,
  open,
  onClose,
}: {
  projectId: number;
  /** The stage on screen; see useRejectSavings. */
  stage: SavingsApprovalStage;
  open: boolean;
  onClose: () => void;
}) {
  const [form] = Form.useForm<{ reason: string }>();
  const reject = useRejectSavings();

  const submit = async () => {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    const done = await reject
      .mutateAsync({ id: projectId, stage, reason: values.reason.trim() })
      .catch(() => null); // error toast is shown by the mutation
    if (done) onClose();
  };

  return (
    <Modal
      title="Reject savings"
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText="Reject"
      okButtonProps={{ danger: true }}
      confirmLoading={reject.isPending}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="reason"
          label="Reason"
          rules={[
            { required: true, whitespace: true, message: 'Enter a reason' },
          ]}
          extra="The savings go back to Not sent, so the figures can be fixed and sent again."
        >
          <Input.TextArea rows={4} maxLength={1000} showCount autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  );
}

interface Props {
  project: Project;
  savings: ProjectSavingsInfo;
  /** Opens the project form, where the figures are entered. */
  onEdit: () => void;
}

/** Savings figures, approval steps and history of a project. Only for roles that see savings. */
export function SavingsCard({ project, savings, onEdit }: Props) {
  const { user, canManage, canSeeSavings } = useAuth();
  const { data: history = [], isLoading: historyLoading } = useSavingsHistory(
    project.id,
    canSeeSavings,
  );
  const send = useSendSavings();
  const approve = useApproveSavings();
  const [rejecting, setRejecting] = useState(false);

  const subject: ApprovalSubject = { managerId: project.managerId, savings };
  const sendRefusal = user ? whyCannotSend(user, subject) : null;
  const canSend = !!user && sendRefusal === null;
  // Instead of a missing Send button, Managers and Admins see why it's missing.
  const whyNotSendable =
    canManage && savings.stage === SavingsApprovalStage.NotSent
      ? sendRefusal?.message
      : undefined;
  const canDecide = !!user && whyCannotDecide(user, subject) === null;
  const { calc } = savings;
  const hasFigures = SAVINGS_FIGURE_KEYS.some((key) => savings[key] !== null);
  const action = { id: project.id, stage: savings.stage };

  return (
    <Card
      title={
        <Space>
          Savings
          <ApprovalStageTag stage={savings.stage} />
        </Space>
      }
      extra={
        <Space wrap>
          {canSend && (
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={send.isPending}
              onClick={() => send.mutate(action)}
            >
              Send for approval
            </Button>
          )}
          {canDecide && (
            <>
              <Button
                danger
                icon={<CloseOutlined />}
                onClick={() => setRejecting(true)}
              >
                Reject
              </Button>
              <Popconfirm
                title="Approve these savings?"
                okText="Approve"
                onConfirm={() =>
                  // error toast is shown by the mutation
                  approve.mutateAsync(action).catch(() => undefined)
                }
              >
                <Button
                  type="primary"
                  icon={<CheckOutlined />}
                  loading={approve.isPending}
                >
                  Approve
                </Button>
              </Popconfirm>
            </>
          )}
        </Space>
      }
    >
      <Flex vertical gap={16}>
        {whyNotSendable && (
          <Typography.Text type="secondary">{whyNotSendable}</Typography.Text>
        )}
        {hasFigures ? (
          <Row gutter={[32, 24]}>
            <Col xs={24} xl={14}>
              {calc ? (
                <Flex vertical gap={24}>
                  <FiguresTable savings={savings} calc={calc} />
                  <ApprovalSteps stage={savings.stage} history={history} />
                </Flex>
              ) : (
                <EnteredFigures savings={savings} />
              )}
            </Col>
            <Col xs={24} xl={10}>
              <SavingsHistory history={history} loading={historyLoading} />
            </Col>
          </Row>
        ) : (
          <>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="No savings entered yet."
            >
              {canManage && (
                <Button type="primary" icon={<PlusOutlined />} onClick={onEdit}>
                  Add savings
                </Button>
              )}
            </Empty>
            {history.length > 0 && (
              <SavingsHistory history={history} loading={false} />
            )}
          </>
        )}
      </Flex>
      <RejectModal
        projectId={project.id}
        stage={savings.stage}
        open={rejecting}
        onClose={() => setRejecting(false)}
      />
    </Card>
  );
}
