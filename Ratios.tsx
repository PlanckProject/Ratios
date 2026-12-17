import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BottomNav, type TabId } from './src/components/BottomNav';
import { AppDialogProvider } from './src/components/AppDialogProvider';
import { useAppDialog } from './src/components/AppDialogs';
import { MotionProvider, MotionView } from './src/components/MotionView';
import { colors } from './src/constants/theme';
import { importCollageJson } from './src/services/jsonTransfer';
import { EditorScreen } from './src/screens/EditorScreen';
import { ExportScreen } from './src/screens/ExportScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { NewProjectScreen } from './src/screens/NewProjectScreen';
import { ProjectsScreen } from './src/screens/ProjectsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TemplateDetailScreen } from './src/screens/TemplateDetailScreen';
import { TemplatesScreen } from './src/screens/TemplatesScreen';
import { CollageProvider, useCollages } from './src/store/CollageProvider';
import type { CollageProject, CollageTemplate } from './src/types/collage';

type Route =
  | { name: 'tabs' }
  | { name: 'new-project' }
  | { name: 'editor'; projectId: string; pickTemplateMedia?: boolean }
  | { name: 'export'; projectId: string }
  | { name: 'template'; template: CollageTemplate };

export default function Ratios(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <MotionProvider>
        <AppDialogProvider>
          <CollageProvider>
            <StatusBar style="light" />
            <RatiosApp />
          </CollageProvider>
        </AppDialogProvider>
      </MotionProvider>
    </SafeAreaProvider>
  );
}

function RatiosApp(): React.JSX.Element {
  const showDialog = useAppDialog();
  const {
    hydrated,
    createProject,
    createFromTemplate,
    importDocument,
  } = useCollages();
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [route, setRoute] = useState<Route>({ name: 'tabs' });
  const exitPromptOpen = useRef(false);

  const goHome = useCallback(() => {
    setActiveTab('home');
    setRoute({ name: 'tabs' });
  }, []);

  useEffect(() => {
    if (route.name === 'editor' || route.name === 'export') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!hydrated) {
        return true;
      }
      if (route.name !== 'tabs') {
        setRoute({ name: 'tabs' });
      } else if (activeTab !== 'home') {
        goHome();
      } else if (!exitPromptOpen.current) {
        exitPromptOpen.current = true;
        showDialog('Exit Ratios?', 'Do you want to close the app?', [
          { text: 'Cancel', style: 'cancel', onPress: () => { exitPromptOpen.current = false; } },
          {
            text: 'Exit',
            onPress: () => {
              exitPromptOpen.current = false;
              BackHandler.exitApp();
            },
          },
        ]);
      }
      return true;
    });
    return () => subscription.remove();
  }, [activeTab, goHome, hydrated, route.name, showDialog]);

  if (!hydrated) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  const openProject = (project: CollageProject) => {
    setRoute({ name: 'editor', projectId: project.id });
  };

  const openTemplate = (template: CollageTemplate) => {
    setRoute({ name: 'template', template });
  };

  const importJson = async () => {
    try {
      const document = await importCollageJson();
      if (!document) {
        return;
      }
      const imported = importDocument(document);
      if (imported.documentType === 'collage-project') {
        setRoute({ name: 'editor', projectId: imported.id });
        return;
      }
      setRoute({ name: 'template', template: imported });
    } catch (error: unknown) {
      showDialog(
        'Unable to import JSON',
        error instanceof Error ? error.message : 'The selected file is not a valid Ratios document.',
      );
    }
  };

  if (route.name === 'new-project') {
    return (
      <MotionView key="new-project" style={styles.app}>
        <NewProjectScreen
          onBack={() => setRoute({ name: 'tabs' })}
          onSelect={(aspectRatio) => {
            const project = createProject(aspectRatio);
            setRoute({ name: 'editor', projectId: project.id });
          }}
        />
      </MotionView>
    );
  }

  if (route.name === 'editor') {
    return (
      <MotionView key="editor" style={styles.app}>
        <EditorScreen
          onBack={goHome}
          onExport={() => setRoute({ name: 'export', projectId: route.projectId })}
          pickTemplateMedia={route.pickTemplateMedia}
          projectId={route.projectId}
        />
      </MotionView>
    );
  }

  if (route.name === 'export') {
    return (
      <MotionView key="export" style={styles.app}>
        <ExportScreen
          onBack={() => setRoute({ name: 'editor', projectId: route.projectId })}
          projectId={route.projectId}
        />
      </MotionView>
    );
  }

  if (route.name === 'template') {
    return (
      <MotionView key="template" style={styles.app}>
        <TemplateDetailScreen
          onBack={() => setRoute({ name: 'tabs' })}
          onUseTemplate={() => {
            const project = createFromTemplate(route.template);
            setRoute({ name: 'editor', projectId: project.id, pickTemplateMedia: true });
          }}
          template={route.template}
        />
      </MotionView>
    );
  }

  return (
    <View style={styles.app}>
      <MotionView key={activeTab} style={styles.app}>
        {activeTab === 'home' ? (
          <HomeScreen
            onCreate={() => setRoute({ name: 'new-project' })}
            onImport={() => void importJson()}
            onOpenProject={openProject}
            onOpenTemplate={openTemplate}
            onViewTemplates={() => setActiveTab('templates')}
          />
        ) : null}
        {activeTab === 'templates' ? (
          <TemplatesScreen
            onOpenSettings={() => setActiveTab('settings')}
            onOpenTemplate={openTemplate}
          />
        ) : null}
        {activeTab === 'projects' ? <ProjectsScreen onOpenProject={openProject} /> : null}
        {activeTab === 'settings' ? (
          <SettingsScreen onImport={() => void importJson()} />
        ) : null}
      </MotionView>
      <BottomNav
        active={activeTab}
        onCreate={() => setRoute({ name: 'new-project' })}
        onSelect={setActiveTab}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  app: {
    backgroundColor: colors.background,
    flex: 1,
  },
  loading: {
    alignItems: 'center',
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: 'center',
  },
});
