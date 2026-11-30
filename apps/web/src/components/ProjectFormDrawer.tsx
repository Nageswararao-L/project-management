import {
  changedSavingsFigures,
  Priority,
  type Project,
  type ProjectInput,
  ProjectStatus,
  SavingsApprovalStage,
  type SavingsFigures,
  savingsFiguresEqual,
} from '@pm/shared';
import {
  App,
  Button,
  Col,
  DatePicker,
  Drawer,
  Form,
  Input,
  Row,
  Select,
  Space,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect } from 'react';
import {
  useBrands,
  useDepartments,
  useMembers,
  useSaveProject,
} from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DATE_FORMAT, durationDays, toApiDate } from '../utils/format';
import { SavingsFields } from './SavingsFields';
import { PRIORITY_OPTIONS, PROJECT_STATUS_OPTIONS } from './tags';

interface FormValues extends Omit<ProjectInput, 'startDate' | 'endDate'> {
  schedule: [Dayjs, Dayjs];
}

interface Props {
  open: boolean;
  project?: Project | null;
  onClose: () => void;
  onSaved?: (project: Project) => void;
}

export function ProjectFormDrawer({ open, project, onClose, onSaved }: Props) {
  const [form] = Form.useForm<FormValues>();
  const { modal } = App.useApp();
  const { canSeeSavings } = useAuth();
  const { data: members = [] } = useMembers();
  const { data: departments = [] } = useDepartments();
  const { data: brands = [] } = useBrands();
  const save = useSaveProject();
  const schedule = Form.useWatch('schedule', form);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (project) {
      const { savings } = project;
      form.setFieldsValue({
        ...project,
        departmentId: project.department?.id,
        brandIds: project.brands.map((b) => b.id),
        manualHoursPerMonth: savings?.manualHoursPerMonth,
        systemHoursPerMonth: savings?.systemHoursPerMonth,
        costPerHour: savings?.costPerHour,
        systemCostPerMonth: savings?.systemCostPerMonth,
        schedule: [dayjs(project.startDate), dayjs(project.endDate)],
      });
    } else {
      form.setFieldsValue({
        status: ProjectStatus.Planning,
        priority: Priority.Medium,
      });
    }
  }, [open, project, form]);

  const submit = async () => {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    const {
      schedule: [start, end],
      manualHoursPerMonth,
      systemHoursPerMonth,
      costPerHour,
      systemCostPerMonth,
      ...rest
    } = values;
    // The savings fields are only in the form for roles that see savings.
    const figures: SavingsFigures | null = canSeeSavings
      ? {
          manualHoursPerMonth: manualHoursPerMonth ?? null,
          systemHoursPerMonth: systemHoursPerMonth ?? null,
          costPerHour: costPerHour ?? null,
          systemCostPerMonth: systemCostPerMonth ?? null,
        }
      : null;
    const savings = project?.savings;
    if (
      figures &&
      savings &&
      savings.stage !== SavingsApprovalStage.NotSent &&
      !savingsFiguresEqual(savings, figures)
    ) {
      const confirmed = await modal.confirm({
        title: 'Changing these figures will restart approval. Continue?',
        okText: 'Continue',
      });
      if (!confirmed) return;
    }
    // An edit sends only the figures that changed, so it never overwrites
    // figures someone else changed meanwhile with the ones loaded here.
    const figuresToSend =
      figures && savings ? changedSavingsFigures(savings, figures) : figures;
    const saved = await save
      .mutateAsync({
        id: project?.id,
        data: {
          ...rest,
          ...figuresToSend,
          departmentId: rest.departmentId ?? null,
          brandIds: rest.brandIds ?? [],
          description: rest.description || null,
          managerId: rest.managerId ?? null,
          startDate: toApiDate(start),
          endDate: toApiDate(end),
        },
      })
      .catch(() => null); // error toast is shown by the mutation
    if (!saved) return;
    onSaved?.(saved);
    onClose();
  };

  return (
    <Drawer
      title={project ? `Edit ${project.code}` : 'New project'}
      size={560}
      open={open}
      onClose={onClose}
      destroyOnHidden
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" loading={save.isPending} onClick={submit}>
            {project ? 'Save changes' : 'Create project'}
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item
          name="name"
          label="Project name"
          rules={[
            {
              required: true,
              whitespace: true,
              message: 'Enter a project name',
            },
          ]}
        >
          <Input placeholder="Customer Portal Revamp" maxLength={150} />
        </Form.Item>
        <Form.Item
          name="schedule"
          label="Schedule (start – end date)"
          rules={[
            { required: true, message: 'Select the start and end dates' },
          ]}
          extra={
            schedule?.[0] && schedule?.[1]
              ? `${durationDays(toApiDate(schedule[0]), toApiDate(schedule[1]))} days`
              : undefined
          }
        >
          <DatePicker.RangePicker
            format={DATE_FORMAT}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="status"
              label="Status"
              rules={[{ required: true }]}
            >
              <Select options={PROJECT_STATUS_OPTIONS} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="priority"
              label="Priority"
              rules={[{ required: true }]}
            >
              <Select options={PRIORITY_OPTIONS} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="departmentId" label="Department">
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Select a department"
            options={departments.map((d) => ({ value: d.id, label: d.name }))}
          />
        </Form.Item>
        <Form.Item name="brandIds" label="Brands">
          <Select
            mode="multiple"
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Select brands"
            options={brands.map((b) => ({ value: b.id, label: b.name }))}
          />
        </Form.Item>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="managerId" label="Project manager">
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="Select a manager"
                options={members.map((m) => ({ value: m.id, label: m.name }))}
              />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="description" label="Description">
          <Input.TextArea
            rows={4}
            placeholder="Goals, scope and key deliverables"
          />
        </Form.Item>
        {canSeeSavings && <SavingsFields />}
      </Form>
    </Drawer>
  );
}
