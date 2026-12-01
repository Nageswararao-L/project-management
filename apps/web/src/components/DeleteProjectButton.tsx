import { DeleteOutlined } from '@ant-design/icons';
import { type Project, whyCannotDeleteProject } from '@pm/shared';
import { Button, Popconfirm, Tooltip } from 'antd';
import { useDeleteProject } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';

interface Props {
  project: Project;
  /** Icon-only button, for table rows. */
  compact?: boolean;
  onDeleted?: () => void;
}

/**
 * Deletes the project after a confirmation. Disabled, with the reason, when its
 * savings were ever sent for approval, which the API refuses.
 */
export function DeleteProjectButton({ project, compact, onDeleted }: Props) {
  const { canSeeSavings } = useAuth();
  const deleteProject = useDeleteProject();
  const blocked =
    canSeeSavings &&
    !!project.savings &&
    whyCannotDeleteProject(project.savings) !== null;

  const button = (
    <Button
      type={compact ? 'text' : 'default'}
      danger
      icon={<DeleteOutlined />}
      disabled={blocked}
      aria-label={compact ? 'Delete' : undefined}
    >
      {!compact && 'Delete'}
    </Button>
  );
  if (blocked) {
    return (
      <Tooltip title="Projects with savings in approval or an approval history can't be deleted. Set the status to Cancelled instead.">
        {button}
      </Tooltip>
    );
  }
  return (
    <Popconfirm
      title={`Delete ${project.code}?`}
      description="This also deletes all of its tasks."
      okText="Delete"
      okButtonProps={{ danger: true }}
      onConfirm={() =>
        deleteProject
          .mutateAsync(project.id)
          // error toast is shown by the mutation
          .then(onDeleted, () => undefined)
      }
    >
      {button}
    </Popconfirm>
  );
}
