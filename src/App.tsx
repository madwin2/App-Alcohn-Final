import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import HomePage from './app/home/index'
import PedidosPage from './app/pedidos/index'
import ProduccionPage from './app/produccion/index'
import ProgramasPage from './app/programas/index'
import EnviosPage from './app/envios/index'
import EnviosHistorialPage from './app/envios/historial/index'
import ErroresPage from './app/errores/index'
import StockPage from './app/stock/index'
import EconomiaPage from './app/economia/index'
import GastosPage from './app/gastos/index'
import FacturasPage from './app/facturas/index'
import MockupsPage from './app/mockups/index'
import PreciosPage from './app/precios/index'
import InnovacionPage from './app/innovacion/index'
import VectorizacionPage from './app/vectorizacion/index'
import ComercialPage from './app/comercial/index'
import ComercialDashboardPage from './app/comercial/dashboard'
import LoginPage from './app/login/index'
import ConfiguracionPage from './app/configuracion/index'
import WhatsAppPage from './app/whatsapp/index'
import TestEtiquetasPdfPage from './app/dev/TestEtiquetasPdfPage'
import WhatsNewSandboxPage from './app/dev/WhatsNewSandboxPage'
import VectorizarTourSandboxPage from './app/dev/VectorizarTourSandboxPage'
import AppUpdateSandboxPage from './app/dev/AppUpdateSandboxPage'
import ProgramasCardSandboxPage from './app/dev/ProgramasCardSandboxPage'
import ProgramasBoardSandboxPage from './app/dev/ProgramasBoardSandboxPage'
import ProgramasTourSandboxPage from './app/dev/ProgramasTourSandboxPage'
import ControlGastosSandboxPage from './app/dev/ControlGastosSandboxPage'
import HomeNuevaSandboxPage from './app/dev/HomeNuevaSandboxPage'
import CorchoSandboxPage from './app/dev/CorchoSandboxPage'
import PerfilTourSandboxPage from './app/dev/PerfilTourSandboxPage'
import ChequeoFresaSandboxPage from './app/dev/ChequeoFresaSandboxPage'
import ProgramPreparationSandboxPage from './app/dev/ProgramPreparationSandboxPage'
import ProgramasMesaSandboxPage from './app/dev/ProgramasMesaSandboxPage'
import StockPendienteSandboxPage from './app/stock-pendiente/index'
import CentroPage from './app/centro/index'
import PerfilPage from './app/perfil/index'
import CorchoPage from './app/corcho/index'
import CamaraPage from './app/camara/index'
import ExtensionNuevoPedidoPage from './app/extension/nuevo-pedido/index'
import { AuthenticatedLayout } from './components/auth/AuthenticatedLayout'
import { AppUpdatesHost } from './components/global/AppUpdatesHost'
import { OrderTasksOverlay } from './components/global/OrderTasksOverlay'
import { OrdersScopeLayout } from './components/orders/OrdersScope'
import { FabricationSizeDialogHost } from './components/shared/FabricationSizeDialogHost'
import { ConfirmarWhatsappActualizadoHost } from './components/global/ConfirmarWhatsappActualizadoHost'

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-background">
        <OrderTasksOverlay />
        <FabricationSizeDialogHost />
        <ConfirmarWhatsappActualizadoHost />
        <AppUpdatesHost />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/stock-pendiente" element={<StockPendienteSandboxPage />} />
          {/* Ventana que abre la extensión de WhatsApp: sin menú, con su propio login. */}
          <Route path="/extension/nuevo-pedido" element={<ExtensionNuevoPedidoPage />} />
          {import.meta.env.DEV ? <Route path="/dev/corcho" element={<CorchoSandboxPage />} /> : null}
          <Route element={<AuthenticatedLayout />}>
            <Route element={<OrdersScopeLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/pedidos" element={<PedidosPage />} />
              <Route path="/envios" element={<EnviosPage />} />
              <Route path="/envios/historial" element={<EnviosHistorialPage />} />
              <Route path="/envios/:carrier" element={<EnviosPage />} />
              <Route path="/economia" element={<EconomiaPage />} />
              <Route path="/comercial/dashboard" element={<ComercialDashboardPage />} />
              {import.meta.env.DEV ? <Route path="/dev/home" element={<HomeNuevaSandboxPage />} /> : null}
              {import.meta.env.DEV ? <Route path="/dev/home/:persona" element={<HomeNuevaSandboxPage />} /> : null}
            </Route>
            <Route path="/produccion" element={<ProduccionPage />} />
            <Route path="/programas" element={<ProgramasPage />} />
            <Route path="/camara" element={<CamaraPage />} />
            <Route path="/errores" element={<ErroresPage />} />
            <Route path="/stock" element={<StockPage />} />
            <Route path="/gastos" element={<GastosPage />} />
            <Route path="/facturas" element={<FacturasPage />} />
            <Route path="/mockups" element={<MockupsPage />} />
            <Route path="/precios" element={<PreciosPage />} />
            <Route path="/comercial" element={<ComercialPage />} />
            <Route path="/innovacion" element={<InnovacionPage />} />
            <Route path="/vectorizacion" element={<VectorizacionPage />} />
            <Route path="/configuracion" element={<ConfiguracionPage />} />
            <Route path="/whatsapp" element={<WhatsAppPage />} />
            <Route path="/centro" element={<CentroPage />} />
            <Route path="/centro/articulos/:slug" element={<CentroPage />} />
            <Route path="/perfil" element={<PerfilPage />} />
            <Route path="/corcho" element={<CorchoPage />} />
          </Route>
          <Route path="/admin/registros" element={<Navigate to="/pedidos" replace />} />
          {import.meta.env.DEV ? (
            <>
              <Route path="/dev/test-etiquetas-pdf" element={<TestEtiquetasPdfPage />} />
              <Route path="/dev/whats-new" element={<WhatsNewSandboxPage />} />
              <Route path="/dev/vectorizar-tour" element={<VectorizarTourSandboxPage />} />
              <Route path="/dev/app-update" element={<AppUpdateSandboxPage />} />
              <Route path="/dev/programas-card" element={<ProgramasCardSandboxPage />} />
              <Route path="/dev/programas" element={<ProgramasBoardSandboxPage />} />
              <Route path="/dev/programas-tour" element={<ProgramasTourSandboxPage />} />
              <Route path="/dev/perfil-tour" element={<PerfilTourSandboxPage />} />
              <Route path="/dev/control-gastos" element={<ControlGastosSandboxPage />} />
              <Route path="/dev/chequeo-fresa" element={<ChequeoFresaSandboxPage />} />
              <Route path="/dev/preparacion-programas" element={<ProgramPreparationSandboxPage />} />
              <Route path="/dev/mesa-programas" element={<ProgramasMesaSandboxPage />} />
            </>
          ) : null}
        </Routes>
      </div>
    </Router>
  )
}

export default App
