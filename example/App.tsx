import { useState } from 'react';

import { Showcase } from './Showcase';
import { TestBench } from './TestBench';

export default function App() {
  const [testing, setTesting] = useState(false);

  return testing ? <TestBench /> : <Showcase onOpenTestBench={() => setTesting(true)} />;
}
