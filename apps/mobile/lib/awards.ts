import { Car, CreditCard, Music2, PiggyBank, Receipt, Scale, ShoppingBag, Trophy, Utensils } from "lucide-react-native";
import { brand, categoryColors, colors } from "./theme";

/** Icon + accent colour for each recap award key (from the server). */
export function awardStyle(key: string): { icon: any; color: string } {
  switch (key) {
    case "foodie":
      return { icon: Utensils, color: categoryColors.food.color };
    case "banker":
      return { icon: CreditCard, color: brand.primary };
    case "road":
      return { icon: Car, color: categoryColors.taxi.color };
    case "shopping":
      return { icon: ShoppingBag, color: categoryColors.shopping.color };
    case "party":
      return { icon: Music2, color: categoryColors.entertainment.color };
    case "bills":
      return { icon: Receipt, color: colors.textSecondary };
    case "budget":
      return { icon: PiggyBank, color: colors.positiveDark };
    case "pending":
      return { icon: Scale, color: colors.warningText };
    default:
      return { icon: Trophy, color: brand.recap };
  }
}
