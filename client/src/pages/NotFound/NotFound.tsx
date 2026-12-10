import { Link } from 'react-router-dom';

import { Button } from '@client/src/components/ui/button';

const NotFound = () => {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-6">
      <div className="text-7xl font-semibold tracking-tight text-foreground md:text-8xl">
        404
      </div>
      <div className="text-base text-muted-foreground">
        抱歉，您访问的页面不存在
      </div>
      <Button asChild>
        <Link to="/">返回首页</Link>
      </Button>
    </div>
  );
};

export default NotFound;
