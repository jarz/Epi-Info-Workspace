using System;
using System.Configuration;
using System.Net;
using System.Net.Security;
using System.Reflection;
using System.Security.Cryptography.X509Certificates;
using System.ServiceModel;
using System.Web;
using System.Web.Mvc;
using System.Web.Routing;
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
#if WEB_ENTER
            RouteTable.Routes.MapRoute(
                "SyntheticLogin", "SyntheticLogin",
                new { controller = "Login", action = "Index" },
                new[] { "Epi.Web.MVC.Controllers" });
#else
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
    }

}
