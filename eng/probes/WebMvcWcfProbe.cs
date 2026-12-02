using System;
using System.Configuration;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Reflection;
using System.Security.Cryptography.X509Certificates;
using System.ServiceModel;
using System.Web;
using System.Web.Mvc;
using System.Web.Routing;
using System.Web.Security;
using Epi.Web.MVC;

#if WEB_ENTER
using DataService = Epi.Web.MVC.DataServiceClient.IEWEDataService;
using IntegratedService = Epi.Web.WCF.SurveyService.IEWEDataService;
#else
using DataService = Epi.Web.MVC.DataServiceClient.IDataService;
using IntegratedService = Epi.Web.WCF.SurveyService.IDataService;
#endif

namespace SyntheticWebProbe
{
    public class ProbeApplication : HttpApplication
    {
        protected void Application_Start()
        {
            foreach (var assembly in new[]
            {
                new { Name = "System.Web.Http", Setting = "SyntheticWebApiVersion" },
                new { Name = "System.Web.Http.WebHost", Setting = "SyntheticWebApiHostVersion" },
                new { Name = "System.Net.Http.Formatting", Setting = "SyntheticHttpFormattingVersion" }
            })
            {
                Assembly loaded = Assembly.Load(assembly.Name +
                    ", Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35");
                if (loaded.GetName().Version.ToString() != ConfigurationManager.AppSettings[assembly.Setting])
                    throw new InvalidOperationException("The synthetic MVC host resolved an unexpected version of " + assembly.Name + ".");
            }
#if WEB_ENTER
            foreach (var legacy in new[]
            {
                new { Name = "System.Web.Mvc", Version = new Version(4, 0, 0, 0) },
                new { Name = "System.Web.WebPages", Version = new Version(2, 0, 0, 0) },
                new { Name = "System.Web.Helpers", Version = new Version(2, 0, 0, 0) }
            })
            {
                var packaged = AssemblyName.GetAssemblyName(Path.Combine(HttpRuntime.BinDirectory, legacy.Name + ".dll"));
                if (packaged.Version == legacy.Version) continue;
                var request = new AssemblyName(packaged.FullName) { Version = legacy.Version };
                if (Assembly.Load(request).GetName().Version != packaged.Version)
                    throw new InvalidOperationException("Legacy reference " + request + " did not bind to " + packaged + ".");
            }
#endif

            string thumbprint = ConfigurationManager.AppSettings["SyntheticCertificateThumbprint"];
            int port = int.Parse(ConfigurationManager.AppSettings["SyntheticHttpsPort"]);
            ServicePointManager.ServerCertificateValidationCallback =
                delegate(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors errors)
                {
                    var request = sender as HttpWebRequest;
                    return request != null && request.RequestUri.Host == "localhost" &&
                        request.RequestUri.Port == port && certificate != null &&
                        string.Equals(certificate.GetCertHashString(), thumbprint, StringComparison.OrdinalIgnoreCase);
                };
            typeof(MvcApplication).GetMethod("Application_Start", BindingFlags.Instance | BindingFlags.NonPublic)
                .Invoke(new MvcApplication(), null);
            RouteTable.Routes.MapRoute(
                "SyntheticWcfProbe", "SyntheticWcfProbe/{action}",
                new { controller = "SyntheticWcfProbe", action = "Check" },
                new[] { "SyntheticWebProbe" });
#if !WEB_ENTER
            RouteTable.Routes.MapRoute(
                "SyntheticHome", "SyntheticHome",
                new { controller = "Home", action = "Default" },
                new[] { "Epi.Web.MVC.Controllers" });
#endif
        }

        protected void Application_Error()
        {
            Exception error = Server.GetLastError();
            Response.StatusCode = 500;
            Response.ContentType = "text/html";
            Response.Write("<title>" + HttpUtility.HtmlEncode(error.ToString()) + "</title>");
            Server.ClearError();
        }
    }

    public sealed class SyntheticWcfProbeController : Controller
    {
#if WEB_ENTER
        [Authorize]
        public ActionResult SignInSession()
        {
            return Json(new
            {
                name = User.Identity.Name,
                email = Session["UserEmailAddress"],
                hasUserId = Session["UserId"] is string
            }, JsonRequestBehavior.AllowGet);
        }
#endif

        public ActionResult Check(string surveyId, string responseId)
        {
            if (Bootstrapper.IsIntegrated)
            {
                var integrated = DependencyResolver.Current.GetService<IntegratedService>();
                if (integrated == null) throw new InvalidOperationException("The integrated data service was not resolved.");
                return Json(new
                {
                    mode = "integrated",
                    present = integrated.HasResponse(surveyId, responseId),
                    missing = integrated.HasResponse(surveyId, Guid.NewGuid().ToString())
                }, JsonRequestBehavior.AllowGet);
            }
            var service = DependencyResolver.Current.GetService<DataService>();
            if (service == null) throw new InvalidOperationException("The configured data service was not resolved.");
            try
            {
                bool present = service.HasResponse(surveyId, responseId);
                bool missing = service.HasResponse(surveyId, Guid.NewGuid().ToString());
                return Json(new { mode = "external", present, missing }, JsonRequestBehavior.AllowGet);
            }
            finally
            {
                var channel = service as ICommunicationObject;
                if (channel != null) channel.Abort();
            }
        }

#if !WEB_ENTER
        public ActionResult SurveyInfo(string surveyId)
        {
            var facade = DependencyResolver.Current.GetService<Epi.Web.MVC.Facade.ISurveyFacade>();
            if (facade == null) throw new InvalidOperationException("The survey facade was not resolved.");
            var survey = facade.GetSurveyInfoModel(surveyId);
            return Json(new
            {
                surveyName = survey.SurveyName,
                startDate = survey.StartDate.ToString("o"),
                closingDate = survey.ClosingDate.ToString("o"),
                active = survey.ClosingDate >= DateTime.Now && survey.StartDate <= DateTime.Now
            }, JsonRequestBehavior.AllowGet);
        }

        [HttpPost]
        public ActionResult ManagerSignIn()
        {
            string key = ConfigurationManager.AppSettings["SyntheticManagerKey"];
            if (!Request.IsLocal || string.IsNullOrEmpty(key) ||
                !string.Equals(key, Request.Headers["X-Synthetic-Manager-Key"], StringComparison.Ordinal))
                return new HttpStatusCodeResult(HttpStatusCode.Forbidden);

            FormsAuthentication.SetAuthCookie("synthetic-manager@example.test", false, Request.ApplicationPath);
            return new HttpStatusCodeResult(HttpStatusCode.NoContent);
        }
#endif
    }

}
