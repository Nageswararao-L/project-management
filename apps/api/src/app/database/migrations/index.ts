import { InitialSchema1798000000000 } from './1798000000000-initial-schema';
import { MemberLogin1798000000001 } from './1798000000001-member-login';
import { ProjectSavings1798000000002 } from './1798000000002-project-savings';
import { ProjectCodeCounter1798000000003 } from './1798000000003-project-code-counter';
import { DepartmentsBrands1798000000004 } from './1798000000004-departments-brands';

// Migrations are listed explicitly because the API is bundled with webpack,
// so TypeORM cannot discover them with a glob at runtime.
export const migrations = [
  InitialSchema1798000000000,
  MemberLogin1798000000001,
  ProjectSavings1798000000002,
  ProjectCodeCounter1798000000003,
  DepartmentsBrands1798000000004,
];
