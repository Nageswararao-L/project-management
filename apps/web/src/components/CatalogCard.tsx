import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import type { CatalogInput, CatalogItem } from '@pm/shared';
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tooltip,
} from 'antd';
import { useEffect, useState } from 'react';

type SaveValue = { id?: number } & CatalogInput;

interface Props {
  title: string;
  singular: string;
  items: CatalogItem[];
  loading: boolean;
  onSave: (value: SaveValue) => Promise<unknown>;
  onDelete: (id: number) => Promise<unknown>;
}

function NameModal({
  singular,
  item,
  open,
  saving,
  onClose,
  onSave,
}: {
  singular: string;
  item?: CatalogItem;
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (value: SaveValue) => Promise<unknown>;
}) {
  const [form] = Form.useForm<CatalogInput>();

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ name: item?.name });
  }, [open, item, form]);

  const submit = async () => {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    const saved = await onSave({ id: item?.id, name: values.name.trim() })
      .then(() => true)
      .catch(() => false);
    if (saved) onClose();
  };

  return (
    <Modal
      title={item ? `Rename ${singular}` : `Add ${singular}`}
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText={item ? 'Save' : 'Add'}
      confirmLoading={saving}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item
          name="name"
          label="Name"
          rules={[
            { required: true, whitespace: true, message: 'Enter a name' },
          ]}
        >
          <Input maxLength={150} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function CatalogCard({
  title,
  singular,
  items,
  loading,
  onSave,
  onDelete,
}: Props) {
  const [modal, setModal] = useState<{ open: boolean; item?: CatalogItem }>({
    open: false,
  });
  const [saving, setSaving] = useState(false);

  const save = async (value: SaveValue) => {
    setSaving(true);
    try {
      return await onSave(value);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={title}
      extra={
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setModal({ open: true })}
        >
          Add
        </Button>
      }
    >
      <Table<CatalogItem>
        rowKey="id"
        size="middle"
        loading={loading}
        dataSource={items}
        pagination={false}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          {
            title: 'Projects',
            dataIndex: 'projectCount',
            width: 100,
            align: 'right',
          },
          {
            key: 'actions',
            width: 100,
            align: 'right',
            render: (_, item) => (
              <Space size={0}>
                <Tooltip title="Rename">
                  <Button
                    type="text"
                    aria-label={`Rename ${item.name}`}
                    icon={<EditOutlined />}
                    onClick={() => setModal({ open: true, item })}
                  />
                </Tooltip>
                {item.projectCount > 0 ? (
                  <Tooltip
                    title={`Used by ${item.projectCount} project(s) — can't be deleted.`}
                  >
                    <Button
                      type="text"
                      danger
                      disabled
                      aria-label={`Delete ${item.name}`}
                      icon={<DeleteOutlined />}
                    />
                  </Tooltip>
                ) : (
                  <Popconfirm
                    title={`Delete ${item.name}?`}
                    okText="Delete"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => onDelete(item.id).catch(() => null)}
                  >
                    <Button
                      type="text"
                      danger
                      aria-label={`Delete ${item.name}`}
                      icon={<DeleteOutlined />}
                    />
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      <NameModal
        singular={singular}
        item={modal.item}
        open={modal.open}
        saving={saving}
        onClose={() => setModal({ open: false })}
        onSave={save}
      />
    </Card>
  );
}
