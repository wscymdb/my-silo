import { AppProvider } from './providers/AppProvider';
import { UploadProvider } from './providers/UploadProvider';
import { AppRouter } from './router';

export default function App() {
  return <AppProvider><UploadProvider><AppRouter /></UploadProvider></AppProvider>;
}
